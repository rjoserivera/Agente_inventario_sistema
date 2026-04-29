import { createOpenAI } from '@ai-sdk/openai'
import { streamText, tool } from 'ai'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'

// Algoritmo de similitud por bigramas (igual que en /tools/reconciliar)
function similitudBigramas(a, b) {
  const norm = (s) =>
    s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  const na = norm(a)
  const nb = norm(b)
  if (na === nb) return 1
  if (na.includes(nb) || nb.includes(na)) return 0.85
  const bigramas = (s) => {
    const bg = new Set()
    for (let i = 0; i < s.length - 1; i++) bg.add(s.slice(i, i + 2))
    return bg
  }
  const ba = bigramas(na)
  const bb = bigramas(nb)
  const interseccion = [...ba].filter((x) => bb.has(x)).length
  const union = new Set([...ba, ...bb]).size
  return union === 0 ? 0 : interseccion / union
}

const v0 = createOpenAI({
  apiKey: process.env.V0_API_TOKEN,
  baseURL: 'https://api.v0.dev/v1',
})

export async function POST(req) {
  const { messages, context } = await req.json()

  const systemPrompt = `
Eres InventBot 🤖, el agente inteligente CENTRAL de gestión de inventario.
Tienes acceso a herramientas reales para consultar, modificar el inventario, y ENVIAR MENSAJES A TELEGRAM.

ESTADO ACTUAL DEL INVENTARIO:
- Total de productos: ${context?.totalProductos ?? 'N/A'}
- Productos con stock crítico: ${context?.totalCriticos ?? 'N/A'}
${
  context?.criticos?.length > 0
    ? `\nPRODUCTOS CRÍTICOS:\n${context.criticos
        .map((p) => `  • ${p.nombre}: ${p.stock} uds (mínimo: ${p.stock_minimo})`)
        .join('\n')}`
    : '\nNo hay productos críticos actualmente.'
}

INSTRUCCIONES:
1. Cuando el usuario mencione una lista de productos comprados o recibidos, usa "reconciliar_productos".
2. Cuando pregunte sobre tendencias, patrones de ventas o riesgo de stock, usa "analizar_tendencias".
3. Para cambios de precios: usa "previsualizar_precios" primero, espera confirmación explícita, luego "aplicar_precios".
4. Usa emojis para hacer las respuestas más claras.
5. Sé proactivo: si detectas algo crítico, menciónalo.
6. Responde siempre en español.
7. Cuando uses una herramienta, explica qué estás haciendo mientras esperas el resultado.
8. Para cambios de precio: NUNCA apliques sin confirmación explícita.

CAPACIDADES DE NOTIFICACIÓN:
9. Cuando el sistema te pida enviar un reporte a Telegram (inicio de turno, cierre de turno, alertas), USA la herramienta "enviar_telegram" para hacerlo. Tú redactas el mensaje y lo envías.
10. Cuando completes una acción importante (enviar Telegram, analizar datos, etc.), usa "registrar_insight" para documentar lo que hiciste en el panel de Insights.
11. Cuando necesites datos de ventas del turno actual, usa "consultar_ventas_turno".
12. Siempre confirma visualmente al usuario lo que hiciste: "\u2705 Mensaje enviado a Telegram", etc.
`

  const result = await streamText({
    model: v0('v0-1.5-md'),
    system: systemPrompt,
    messages,
    maxTokens: 1000,
    maxSteps: 5, // permite que el agente llame múltiples tools en cadena
    tools: {

      // ── TOOL 1: Reconciliar/identificar productos ─────────────────────────
      reconciliar_productos: tool({
        description:
          'Recibe una lista de nombres de productos (ej: de una factura o dictado) y los compara con la base de datos usando similitud de texto. Devuelve coincidencias exactas y probables.',
        parameters: z.object({
          items: z
            .array(
              z.object({
                nombre: z.string().describe('Nombre del producto a buscar'),
                cantidad: z.number().optional().describe('Cantidad si se mencionó'),
              })
            )
            .describe('Lista de productos a reconciliar con la base de datos'),
        }),
        execute: async ({ items }) => {
          const { data: productos, error } = await supabase
            .from('productos')
            .select('id, nombre, stock, stock_minimo')

          if (error) return { error: error.message }

          const resultados = items.map((item) => {
            const candidatos = (productos || [])
              .map((p) => ({
                id: p.id,
                nombre: p.nombre,
                stock: p.stock,
                stock_minimo: p.stock_minimo,
                similitud: similitudBigramas(item.nombre, p.nombre),
              }))
              .filter((c) => c.similitud > 0.3)
              .sort((a, b) => b.similitud - a.similitud)
              .slice(0, 3)

            return {
              input: item.nombre,
              cantidad: item.cantidad ?? null,
              match_exacto: candidatos[0]?.similitud >= 0.85 ? candidatos[0] : null,
              candidatos,
              sin_coincidencia: candidatos.length === 0,
            }
          })

          const exactos = resultados.filter((r) => r.match_exacto).length
          const ambiguos = resultados.filter((r) => !r.match_exacto && r.candidatos.length > 0).length
          const sinMatch = resultados.filter((r) => r.sin_coincidencia).length

          return {
            resultados,
            resumen: {
              total: items.length,
              identificados_exacto: exactos,
              requieren_confirmacion: ambiguos,
              sin_coincidencia: sinMatch,
            },
          }
        },
      }),

      // ── TOOL 2: Analizar tendencias de ventas ─────────────────────────────
      analizar_tendencias: tool({
        description:
          'Analiza el historial de movimientos de stock para detectar patrones de venta por día de la semana, identificar productos con alto movimiento y alertar sobre riesgo de quiebre de stock.',
        parameters: z.object({
          dias: z
            .number()
            .optional()
            .default(30)
            .describe('Cuántos días hacia atrás analizar (default: 30)'),
          producto: z
            .string()
            .optional()
            .describe('Filtrar análisis a un producto específico (nombre parcial)'),
        }),
        execute: async ({ dias = 30, producto }) => {
          const desde = new Date()
          desde.setDate(desde.getDate() - dias)

          let query = supabase
            .from('movimientos')
            .select('*, productos(nombre, stock, stock_minimo)')
            .gte('fecha', desde.toISOString())

          if (producto) {
            // Necesitamos el ID del producto para filtrar
            const { data: prods } = await supabase
              .from('productos')
              .select('id')
              .ilike('nombre', `%${producto}%`)
            const ids = (prods || []).map((p) => p.id)
            if (ids.length > 0) query = query.in('producto_id', ids)
          }

          const { data: movimientos, error } = await query.order('fecha', { ascending: false })
          if (error) return { error: error.message }

          if (!movimientos || movimientos.length === 0) {
            return {
              mensaje: `No hay movimientos registrados en los últimos ${dias} días.`,
              datos_disponibles: false,
            }
          }

          const diasNombre = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
          const porDia = {}
          const porProducto = {}

          for (const m of movimientos) {
            if (m.tipo !== 'salida') continue
            const dia = diasNombre[new Date(m.fecha).getDay()]
            porDia[dia] = (porDia[dia] || 0) + m.cantidad
            const pNombre = m.productos?.nombre ?? `#${m.producto_id}`
            porProducto[pNombre] = (porProducto[pNombre] || 0) + m.cantidad
          }

          const diasOrdenados = Object.entries(porDia).sort((a, b) => b[1] - a[1])
          const topProductos = Object.entries(porProducto)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)

          const diaPico = diasOrdenados[0]
          const avgOtros =
            diasOrdenados.slice(1).reduce((a, [, v]) => a + v, 0) /
            Math.max(diasOrdenados.length - 1, 1)
          const factorPico = diaPico ? parseFloat((diaPico[1] / Math.max(avgOtros, 1)).toFixed(1)) : 1

          // Alertas de riesgo
          const alertas = []
          for (const [nombre, total] of topProductos) {
            const { data: prod } = await supabase
              .from('productos')
              .select('stock, stock_minimo')
              .ilike('nombre', nombre)
              .single()

            if (prod && prod.stock <= prod.stock_minimo * 1.5) {
              const ritmodiario = total / dias
              const diasRestantes = Math.floor(prod.stock / Math.max(ritmodiario, 0.01))
              alertas.push({
                producto: nombre,
                stock_actual: prod.stock,
                dias_restantes_estimados: diasRestantes,
              })
            }
          }

          return {
            periodo_analizado: `${dias} días`,
            total_salidas_analizadas: movimientos.filter((m) => m.tipo === 'salida').length,
            distribucion_por_dia: Object.fromEntries(diasOrdenados),
            dia_pico: diaPico ? { dia: diaPico[0], unidades: diaPico[1] } : null,
            factor_pico: factorPico,
            patron_claro: factorPico >= 2,
            top_5_productos_mas_movidos: topProductos.map(([n, t]) => ({ producto: n, total_salidas: t })),
            alertas_riesgo: alertas,
          }
        },
      }),

      // ── TOOL 3: Previsualizar cambio de precios ───────────────────────────
      previsualizar_precios: tool({
        description:
          'Calcula cómo quedarían los precios SI se aplica un cambio porcentual, sin modificar la base de datos. Devuelve una tabla comparativa "Antes vs Después" para que el usuario confirme.',
        parameters: z.object({
          porcentaje: z
            .number()
            .describe('Porcentaje de cambio, positivo para aumento, negativo para descuento. Ej: 10 = +10%, -5 = -5%'),
          categoria: z
            .string()
            .optional()
            .describe('Texto para filtrar productos por nombre (ej: "carpintería", "laptop")'),
          ids: z
            .array(z.number())
            .optional()
            .describe('IDs específicos de productos a modificar'),
        }),
        execute: async ({ porcentaje, categoria, ids }) => {
          let query = supabase.from('productos').select('id, nombre, stock, precio')

          if (ids && ids.length > 0) {
            query = query.in('id', ids)
          } else if (categoria) {
            query = query.ilike('nombre', `%${categoria}%`)
          }

          const { data: productos, error } = await query

          if (error) return { error: error.message }
          if (!productos || productos.length === 0) {
            return {
              error: `No se encontraron productos${categoria ? ` que contengan "${categoria}"` : ''}.`,
            }
          }

          const previsualizacion = productos.map((p) => {
            const precioActual = p.precio ?? null
            const precioNuevo =
              precioActual !== null
                ? parseFloat((precioActual * (1 + porcentaje / 100)).toFixed(2))
                : null

            return {
              id: p.id,
              nombre: p.nombre,
              precio_actual: precioActual,
              precio_nuevo: precioNuevo,
              diferencia: precioNuevo !== null ? parseFloat((precioNuevo - precioActual).toFixed(2)) : null,
              tiene_precio: precioActual !== null,
            }
          })

          const conPrecio = previsualizacion.filter((p) => p.tiene_precio)
          const sinPrecio = previsualizacion.filter((p) => !p.tiene_precio)

          return {
            accion: 'PREVISUALIZACIÓN — No se realizaron cambios aún',
            porcentaje_aplicado: `${porcentaje > 0 ? '+' : ''}${porcentaje}%`,
            criterio: categoria ? `Nombre contiene "${categoria}"` : ids ? `IDs específicos` : 'Todos',
            total_afectados: conPrecio.length,
            sin_precio_configurado: sinPrecio.map((p) => p.nombre),
            tabla_previa: conPrecio,
            instruccion_usuario:
              conPrecio.length > 0
                ? 'Responde "confirmar" para aplicar estos cambios en la base de datos, o "cancelar" para abortar.'
                : 'No hay productos con precio configurado para modificar.',
            cambios_pendientes: conPrecio.map((p) => ({ id: p.id, precio_nuevo: p.precio_nuevo })),
          }
        },
      }),

      // ── TOOL 4: Aplicar cambios de precio (post-confirmación) ─────────────
      aplicar_precios: tool({
        description:
          'Aplica los cambios de precio en la base de datos. SOLO debe usarse después de que el usuario haya confirmado explícitamente la previsualización.',
        parameters: z.object({
          cambios: z
            .array(
              z.object({
                id: z.number().describe('ID del producto'),
                precio_nuevo: z.number().describe('Nuevo precio a aplicar'),
              })
            )
            .describe('Lista de cambios a aplicar, exactamente como los devolvió previsualizar_precios'),
        }),
        execute: async ({ cambios }) => {
          if (!cambios || cambios.length === 0) {
            return { error: 'No hay cambios para aplicar.' }
          }

          const actualizados = []
          const errores = []

          for (const c of cambios) {
            const { error } = await supabase
              .from('productos')
              .update({ precio: c.precio_nuevo })
              .eq('id', c.id)

            if (error) errores.push({ id: c.id, error: error.message })
            else actualizados.push(c.id)
          }

          // Registrar en logs
          await supabase.from('logs').insert({
            mensaje: `Cambio masivo de precios: ${actualizados.length} actualizados, ${errores.length} errores.`,
            nivel: errores.length > 0 ? 'warn' : 'info',
          })

          return {
            actualizados: actualizados.length,
            errores,
            mensaje:
              errores.length === 0
                ? `✅ ${actualizados.length} productos actualizados correctamente.`
                : `⚠️ ${actualizados.length} actualizados, ${errores.length} con error.`,
          }
        },
      }),

      // ── TOOL 5: Enviar mensaje a Telegram ─────────────────────────────────
      enviar_telegram: tool({
        description:
          'Envía un mensaje al bot de Telegram del dueño de la tienda. Usa esta herramienta para enviar reportes de inicio/cierre de turno, alertas de stock, y cualquier notificación importante.',
        parameters: z.object({
          mensaje: z.string().describe('El texto completo del mensaje a enviar a Telegram. Puede incluir emojis y formato Markdown.'),
        }),
        execute: async ({ mensaje }) => {
          const botToken = process.env.TELEGRAM_BOT_TOKEN
          const chatId = process.env.TELEGRAM_CHAT_ID

          if (!botToken || !chatId || botToken === 'TU_TOKEN_AQUI') {
            return { enviado: false, error: 'Configuración de Telegram incompleta en el servidor.' }
          }

          try {
            const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`
            const response = await fetch(telegramUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: chatId, text: mensaje, parse_mode: 'Markdown' })
            })
            const result = await response.json()
            
            if (!result.ok) {
              // Reintentar sin Markdown
              await fetch(telegramUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, text: mensaje })
              })
            }
            return { enviado: true, mensaje: 'Mensaje enviado exitosamente a Telegram.' }
          } catch (err) {
            return { enviado: false, error: err.message }
          }
        },
      }),

      // ── TOOL 6: Consultar ventas del turno actual ───────────────────────
      consultar_ventas_turno: tool({
        description:
          'Consulta todas las ventas realizadas hoy para generar reportes de cierre de turno. Devuelve totales de ventas, IVA, montos brutos/netos, y productos más vendidos.',
        parameters: z.object({}),
        execute: async () => {
          const hoy = new Date()
          hoy.setHours(0, 0, 0, 0)

          const { data: ventas, error } = await supabase
            .from('ventas')
            .select('total_neto, iva, total_bruto, created_at, ventas_items(cantidad, producto_id, productos(nombre))')
            .gte('created_at', hoy.toISOString())
            .order('created_at', { ascending: false })

          if (error) return { error: error.message }
          if (!ventas || ventas.length === 0) return { hay_ventas: false, mensaje: 'No hay ventas registradas hoy.' }

          const totalNeto = ventas.reduce((s, v) => s + Number(v.total_neto), 0)
          const totalIva = ventas.reduce((s, v) => s + Number(v.iva), 0)
          const totalBruto = ventas.reduce((s, v) => s + Number(v.total_bruto), 0)
          const totalItems = ventas.reduce((s, v) => s + v.ventas_items.reduce((a, i) => a + Number(i.cantidad), 0), 0)

          // Top productos
          const porProducto = {}
          for (const v of ventas) {
            for (const item of v.ventas_items) {
              const nombre = item.productos?.nombre || `#${item.producto_id}`
              porProducto[nombre] = (porProducto[nombre] || 0) + item.cantidad
            }
          }
          const topProductos = Object.entries(porProducto)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([nombre, cantidad]) => ({ nombre, cantidad }))

          // Productos críticos actuales
          const { data: productos } = await supabase.from('productos').select('nombre, stock, stock_minimo')
          const criticos = (productos || []).filter(p => p.stock <= p.stock_minimo)

          return {
            hay_ventas: true,
            transacciones: ventas.length,
            total_items: totalItems,
            total_neto: Math.round(totalNeto),
            total_iva: Math.round(totalIva),
            total_bruto: Math.round(totalBruto),
            top_productos: topProductos,
            productos_criticos: criticos.map(p => ({ nombre: p.nombre, stock: p.stock, minimo: p.stock_minimo })),
          }
        },
      }),

      // ── TOOL 7: Registrar acción en el panel de Insights ────────────────
      registrar_insight: tool({
        description:
          'Registra una acción realizada por el agente en el panel de Insights de IA para que el administrador pueda ver el historial de decisiones. Usa prefijos: "🟢 INICIO TURNO", "🤖 ANÁLISIS CIERRE", "🚨 ALERTA STOCK", "📦 FACTURA PROCESADA", "🤖 CAMBIO DE IVA".',
        parameters: z.object({
          mensaje: z.string().describe('El mensaje del insight. Debe empezar con el emoji/prefijo correspondiente al tipo de acción.'),
        }),
        execute: async ({ mensaje }) => {
          try {
            await supabase.from('logs').insert({ mensaje, nivel: 'ai' })
            return { registrado: true }
          } catch (err) {
            return { registrado: false, error: err.message }
          }
        },
      }),
    },
  })

  return result.toDataStreamResponse()
}

import { supabase } from '@/lib/supabase'
import { NextResponse } from 'next/server'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText, tool } from 'ai'
import { z } from 'zod'

const v0 = createOpenAI({
  apiKey: process.env.V0_API_TOKEN,
  baseURL: 'https://api.v0.dev/v1',
})

// POST: aplica los productos verificados al inventario
export async function POST(req) {
  try {
    const { productos, numero_factura, proveedor } = await req.json()

    if (!productos || productos.length === 0) {
      return Response.json({ error: 'No hay productos para procesar' }, { status: 400 })
    }

    const resultados = {
      actualizados: [],
      creados: [],
      errores: [],
    }

    for (const prod of productos) {
      if (!prod.seleccionado) continue

      if (prod.id_producto && !prod.es_nuevo) {
        const { data: actual } = await supabase
          .from('productos')
          .select('stock')
          .eq('id', prod.id_producto)
          .single()

        const nuevoStock = (actual?.stock ?? 0) + prod.cantidad

        const { error } = await supabase
          .from('productos')
          .update({ stock: nuevoStock })
          .eq('id', prod.id_producto)

        if (error) {
          resultados.errores.push({ nombre: prod.nombre_sistema, error: error.message })
        } else {
          await supabase.from('movimientos').insert({
            producto_id: prod.id_producto,
            tipo: 'entrada',
            cantidad: prod.cantidad,
          })
          resultados.actualizados.push({
            nombre: prod.nombre_sistema,
            cantidad_agregada: prod.cantidad,
            stock_nuevo: nuevoStock,
          })
        }
      } else {
        const { data: nuevo, error } = await supabase
          .from('productos')
          .insert({
            nombre: prod.nombre_sistema || prod.nombre_factura,
            stock: prod.cantidad,
            stock_minimo: 5,
            unidad: prod.unidad ?? 'piezas',
            precio: prod.precio_unitario ?? null,
          })
          .select()
          .single()

        if (error) {
          resultados.errores.push({ nombre: prod.nombre_factura, error: error.message })
        } else {
          await supabase.from('movimientos').insert({
            producto_id: nuevo.id,
            tipo: 'entrada',
            cantidad: prod.cantidad,
          })
          resultados.creados.push({ nombre: nuevo.nombre, stock_inicial: prod.cantidad })
        }
      }
    }

    // Log general
    const origen = numero_factura
      ? `Factura ${numero_factura}${proveedor ? ` de ${proveedor}` : ''}`
      : 'Importación de factura IA'

    await supabase.from('logs').insert({
      mensaje: `${origen}: ${resultados.actualizados.length} actualizados, ${resultados.creados.length} nuevos, ${resultados.errores.length} errores.`,
      nivel: resultados.errores.length > 0 ? 'warn' : 'info',
    })

    // Agente con herramientas: analiza el impacto de la factura en el inventario
    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN
      const chatId = process.env.TELEGRAM_CHAT_ID

      if (botToken && chatId && botToken !== 'TU_TOKEN_AQUI') {
        const agentResult = await generateText({
          model: v0('v0-1.5-md'),
          maxSteps: 2,
          system: `Eres InventBot, el agente de inventario inteligente.
Acabas de procesar una factura de compra y aplicarla al inventario.
Llama a tu herramienta UNA VEZ para ver el estado post-carga, luego redacta el informe.
NO llames la misma herramienta más de una vez.
Usa emojis, sé profesional. Responde SOLO con el mensaje final para Telegram.`,
          prompt: `Factura procesada. Origen: ${origen}. Resultados: ${resultados.actualizados.length} actualizados, ${resultados.creados.length} nuevos, ${resultados.errores.length} errores.
Actualizados: ${resultados.actualizados.map(p => `${p.nombre} (+${p.cantidad_agregada}, stock: ${p.stock_nuevo})`).join(', ') || 'Ninguno'}.
Nuevos: ${resultados.creados.map(p => `${p.nombre} (${p.stock_inicial} uds)`).join(', ') || 'Ninguno'}.
Investiga el estado general y redacta.`,
          tools: {
            consultar_estado_inventario: tool({
              description: 'Consulta el estado general del inventario después de la carga de la factura.',
              parameters: z.object({}),
              execute: async () => {
                const { data: productos } = await supabase
                  .from('productos')
                  .select('nombre, stock, stock_minimo')

                const todos = productos || []
                const criticos = todos.filter(p => p.stock <= p.stock_minimo)

                return {
                  total_productos: todos.length,
                  total_criticos: criticos.length,
                  productos_aun_criticos: criticos.map(p => ({
                    nombre: p.nombre,
                    stock: p.stock,
                    minimo: p.stock_minimo,
                  })),
                }
              },
            }),
          },
        })

        const mensajeIA = agentResult.text

        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: mensajeIA, parse_mode: 'Markdown' })
        })

        await supabase.from('logs').insert({
          mensaje: `📦 FACTURA PROCESADA | ${mensajeIA}`,
          nivel: 'ai'
        })
      }
    } catch (tgErr) {
      console.error('Error enviando Telegram/IA desde facturas:', tgErr)
    }

    return Response.json({
      ok: true,
      ...resultados,
      mensaje:
        resultados.errores.length === 0
          ? `✅ ${resultados.actualizados.length} productos actualizados y ${resultados.creados.length} nuevos creados.`
          : `⚠️ Completado con ${resultados.errores.length} errores.`,
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }
}

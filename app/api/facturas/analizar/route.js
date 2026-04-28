import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { generateObject } from 'ai'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'

const gemini = createGoogleGenerativeAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
})

// Algoritmo de similitud por bigramas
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


const esquemaFactura = z.object({
  proveedor: z.string().optional().describe('Nombre del proveedor o empresa emisora si se puede leer'),
  numero_factura: z.string().optional().describe('Número o código de la factura si aparece'),
  fecha: z.string().optional().describe('Fecha de la factura si aparece (formato DD/MM/AAAA)'),
  productos: z.array(
    z.object({
      nombre: z.string().describe('Nombre del producto tal como aparece en la factura'),
      cantidad: z.number().describe('Cantidad recibida/comprada'),
      precio_unitario: z.number().optional().describe('Precio unitario si aparece'),
      unidad: z.string().optional().describe('Unidad de medida: piezas, kg, litros, etc.'),
    })
  ).describe('Lista de todos los productos detectados en la factura'),
  confianza: z.enum(['alta', 'media', 'baja']).describe('Confianza general en la lectura de la imagen'),
  notas: z.string().optional().describe('Observaciones sobre la calidad o legibilidad de la imagen'),
})

export async function POST(req) {
  try {
    const formData = await req.formData()
    const archivo = formData.get('factura')

    if (!archivo) {
      return Response.json({ error: 'No se recibió ningún archivo' }, { status: 400 })
    }

    // Convertir a base64 para enviarlo al modelo de visión
    const bytes = await archivo.arrayBuffer()
    const base64 = Buffer.from(bytes).toString('base64')
    const mimeType = archivo.type || 'image/jpeg'
    const dataUrl = `data:${mimeType};base64,${base64}`

    // Llamada a Gemini Flash (visión) para extraer datos estructurados de la imagen
    const { object: datosFactura } = await generateObject({
      model: gemini('gemini-2.5-flash'),
      schema: esquemaFactura,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              image: Buffer.from(bytes),
              mimeType,
            },
            {
              type: 'text',
              text: `Eres un experto en lectura de facturas y documentos comerciales.
Analiza esta imagen de factura y extrae TODOS los productos que aparecen.
Para cada producto identifica:
- El nombre completo del producto
- La cantidad (número de unidades, kg, litros, etc.)
- El precio unitario si está visible
- La unidad de medida. IMPORTANTE: Debes deducir la unidad ('kg', 'litros', 'piezas' o 'metros') basándote en la naturaleza comercial del producto:
  1. Frutas y verduras (tomates, cebollas, etc.) se venden por 'kg', excepto la lechuga que es 'piezas'.
  2. Fiambrería (queso gouda, jamón, etc.) se vende por 'kg' (no uses láminas ni gramos, usa kg).
  3. Panadería (marraquetas, pan) se vende por 'kg'.
  4. Productos envasados (paquetes de arroz, fideos, sal, tarros de palmito, mayonesa, mostaza) se venden por 'piezas' (unidades), sin importar si el envase dice "1kg".

Si la imagen es ilegible o no es una factura, indica confianza "baja" y explícalo en las notas.
Extrae la información exactamente como aparece en el documento. Responde siempre con el JSON del esquema pedido.`,
            },
          ],
        },
      ],
    })

    // Fuzzy matching contra la base de datos
    const { data: productosDB } = await supabase
      .from('productos')
      .select('id, nombre, stock, stock_minimo')

    const productosConMatch = datosFactura.productos.map((prod) => {
      const candidatos = (productosDB || [])
        .map((p) => ({
          id: p.id,
          nombre: p.nombre,
          stock_actual: p.stock,
          stock_minimo: p.stock_minimo,
          similitud: similitudBigramas(prod.nombre, p.nombre),
        }))
        .filter((c) => c.similitud > 0.3)
        .sort((a, b) => b.similitud - a.similitud)
        .slice(0, 3)

      const matchPrincipal = candidatos[0]

      return {
        // Datos de la factura
        nombre_factura: prod.nombre,
        cantidad: prod.cantidad,
        precio_unitario: prod.precio_unitario ?? null,
        unidad: prod.unidad ?? 'piezas',

        // Datos del match en DB
        id_producto: matchPrincipal?.id ?? null,
        nombre_sistema: matchPrincipal?.nombre ?? null,
        stock_actual: matchPrincipal?.stock_actual ?? null,
        stock_minimo: matchPrincipal?.stock_minimo ?? null,
        confianza_match: matchPrincipal
          ? Math.round(matchPrincipal.similitud * 100)
          : 0,
        candidatos_alternativos: candidatos.slice(1),

        // Estado de verificación
        estado: matchPrincipal?.similitud >= 0.85
          ? 'confirmado'
          : matchPrincipal
          ? 'revisar'
          : 'nuevo',

        // ¿Agregar como nuevo producto si no hay match?
        es_nuevo: !matchPrincipal || matchPrincipal.similitud < 0.3,
        seleccionado: true, // por defecto, todos seleccionados
      }
    })

    return Response.json({
      ok: true,
      proveedor: datosFactura.proveedor ?? null,
      numero_factura: datosFactura.numero_factura ?? null,
      fecha: datosFactura.fecha ?? null,
      confianza_lectura: datosFactura.confianza,
      notas_ia: datosFactura.notas ?? null,
      productos: productosConMatch,
      total_detectados: productosConMatch.length,
      resumen: {
        confirmados: productosConMatch.filter((p) => p.estado === 'confirmado').length,
        por_revisar: productosConMatch.filter((p) => p.estado === 'revisar').length,
        nuevos: productosConMatch.filter((p) => p.estado === 'nuevo').length,
      },
    })
  } catch (err) {
    console.error('Error analizando factura:', err)
    return Response.json(
      { error: 'Error al analizar la imagen: ' + err.message },
      { status: 500 }
    )
  }
}

import { supabase } from '@/lib/supabase'

// POST: aplica los productos verificados al inventario
export async function POST(req) {
  try {
    const { productos, numero_factura, proveedor } = await req.json()
    // productos: array de items verificados por el usuario

    if (!productos || productos.length === 0) {
      return Response.json({ error: 'No hay productos para procesar' }, { status: 400 })
    }

    const resultados = {
      actualizados: [],
      creados: [],
      errores: [],
    }

    for (const prod of productos) {
      if (!prod.seleccionado) continue // el usuario deseleccionó este ítem

      if (prod.id_producto && !prod.es_nuevo) {
        // El producto ya existe en la DB → actualizar stock (entrada)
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
          // Registrar movimiento de entrada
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
        // Producto nuevo → crear en inventario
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
          // Registrar movimiento de entrada inicial
          await supabase.from('movimientos').insert({
            producto_id: nuevo.id,
            tipo: 'entrada',
            cantidad: prod.cantidad,
          })
          resultados.creados.push({ nombre: nuevo.nombre, stock_inicial: prod.cantidad })
        }
      }
    }

    // Log general de la importación
    const origen = numero_factura
      ? `Factura ${numero_factura}${proveedor ? ` de ${proveedor}` : ''}`
      : 'Importación de factura IA'

    await supabase.from('logs').insert({
      mensaje: `${origen}: ${resultados.actualizados.length} actualizados, ${resultados.creados.length} nuevos, ${resultados.errores.length} errores.`,
      nivel: resultados.errores.length > 0 ? 'warn' : 'info',
    })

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

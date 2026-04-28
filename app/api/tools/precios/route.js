import { supabase } from '@/lib/supabase'

// GET: previsualizar cambio de precios sin aplicarlo
export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url)
    const categoria = searchParams.get('categoria') // búsqueda por texto en nombre
    const porcentaje = parseFloat(searchParams.get('porcentaje') ?? '0')
    const ids = searchParams.get('ids')?.split(',').map(Number).filter(Boolean)

    if (porcentaje === 0) {
      return Response.json({ error: 'Se requiere un porcentaje distinto de 0' }, { status: 400 })
    }

    let query = supabase.from('productos').select('id, nombre, stock, stock_minimo, precio')

    if (ids && ids.length > 0) {
      query = query.in('id', ids)
    } else if (categoria) {
      query = query.ilike('nombre', `%${categoria}%`)
    }

    const { data: productos, error } = await query

    if (error) return Response.json({ error: error.message }, { status: 500 })
    if (!productos || productos.length === 0) {
      return Response.json({ error: 'No se encontraron productos con esos criterios' }, { status: 404 })
    }

    // Calcular nuevos precios (si el producto no tiene precio, usamos stock como proxy numérico)
    const previsualizacion = productos.map((p) => {
      const precioActual = p.precio ?? null
      const precioNuevo = precioActual !== null
        ? parseFloat((precioActual * (1 + porcentaje / 100)).toFixed(2))
        : null

      return {
        id: p.id,
        nombre: p.nombre,
        stock: p.stock,
        precio_actual: precioActual,
        precio_nuevo: precioNuevo,
        diferencia: precioNuevo !== null ? parseFloat((precioNuevo - precioActual).toFixed(2)) : null,
        tiene_precio: precioActual !== null,
      }
    })

    const conPrecio = previsualizacion.filter((p) => p.tiene_precio)
    const sinPrecio = previsualizacion.filter((p) => !p.tiene_precio)

    return Response.json({
      porcentaje_aplicado: porcentaje,
      criterio: categoria ? `Nombre contiene: "${categoria}"` : ids ? `IDs: ${ids.join(', ')}` : 'Todos',
      total_afectados: conPrecio.length,
      sin_precio_registrado: sinPrecio.length,
      previsualizacion: conPrecio,
      productos_sin_precio: sinPrecio.map((p) => ({ id: p.id, nombre: p.nombre })),
      listo_para_confirmar: conPrecio.length > 0,
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }
}

// POST: aplicar el cambio confirmado por el usuario
export async function POST(req) {
  try {
    const { cambios } = await req.json()
    // cambios: [{ id: number, precio_nuevo: number }]

    if (!cambios || !Array.isArray(cambios) || cambios.length === 0) {
      return Response.json({ error: 'Se requiere un array de cambios confirmados' }, { status: 400 })
    }

    const resultados = []
    const errores = []

    for (const cambio of cambios) {
      const { error } = await supabase
        .from('productos')
        .update({ precio: cambio.precio_nuevo })
        .eq('id', cambio.id)

      if (error) {
        errores.push({ id: cambio.id, error: error.message })
      } else {
        resultados.push(cambio.id)
      }
    }

    // Registrar el cambio en el log
    await supabase.from('logs').insert({
      mensaje: `Cambio masivo de precios aplicado: ${resultados.length} productos actualizados, ${errores.length} errores.`,
      nivel: errores.length > 0 ? 'warn' : 'info',
    })

    return Response.json({
      actualizados: resultados.length,
      errores,
      mensaje:
        errores.length === 0
          ? `✅ Se actualizaron ${resultados.length} productos exitosamente.`
          : `⚠️ Se actualizaron ${resultados.length} de ${cambios.length} productos. Hubo ${errores.length} errores.`,
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }
}

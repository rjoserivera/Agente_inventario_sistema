import { supabase } from '@/lib/supabase'

// Agrupa movimientos por día de la semana y calcula promedios
function analizarPatrones(movimientos) {
  const diasNombre = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
  const porDia = {}
  const porProducto = {}

  for (const m of movimientos) {
    if (m.tipo !== 'salida') continue // Solo interesa lo que "sale" (ventas)

    const fecha = new Date(m.fecha)
    const diaSemana = diasNombre[fecha.getDay()]
    const productoId = m.producto_id
    const productoNombre = m.productos?.nombre ?? `Producto #${productoId}`

    // Acumular por día
    porDia[diaSemana] = (porDia[diaSemana] || 0) + m.cantidad

    // Acumular por producto
    if (!porProducto[productoId]) {
      porProducto[productoId] = { nombre: productoNombre, total: 0, diasActivos: new Set() }
    }
    porProducto[productoId].total += m.cantidad
    porProducto[productoId].diasActivos.add(diaSemana)
  }

  // Calcular el día de mayor actividad
  const diasOrdenados = Object.entries(porDia).sort((a, b) => b[1] - a[1])
  const diaPico = diasOrdenados[0]

  // Detectar si hay una diferencia significativa (>2x)
  const avgOtrosDias =
    diasOrdenados.slice(1).reduce((acc, [, v]) => acc + v, 0) /
    Math.max(diasOrdenados.length - 1, 1)
  const factorPico = diaPico ? diaPico[1] / Math.max(avgOtrosDias, 1) : 1

  // Top 5 productos más movidos
  const topProductos = Object.values(porProducto)
    .map((p) => ({ ...p, diasActivos: p.diasActivos.size }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)

  return {
    distribucion_por_dia: Object.fromEntries(diasOrdenados),
    dia_pico: diaPico ? { dia: diaPico[0], cantidad: diaPico[1] } : null,
    factor_pico: parseFloat(factorPico.toFixed(2)),
    hay_patron_claro: factorPico >= 2,
    top_productos: topProductos,
    total_movimientos_analizados: movimientos.length,
  }
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url)
    const dias = parseInt(searchParams.get('dias') ?? '30')

    const desde = new Date()
    desde.setDate(desde.getDate() - dias)

    const { data: movimientos, error } = await supabase
      .from('movimientos')
      .select('*, productos(nombre)')
      .gte('fecha', desde.toISOString())
      .order('fecha', { ascending: false })

    if (error) return Response.json({ error: error.message }, { status: 500 })

    // Traer productos críticos actuales para el análisis de riesgo
    const { data: productos } = await supabase
      .from('productos')
      .select('id, nombre, stock, stock_minimo')

    const analisis = analizarPatrones(movimientos || [])

    // Agregar alertas de riesgo: productos con stock < 2x su ritmo diario
    const alertas = []
    if (analisis.dia_pico && analisis.hay_patron_claro) {
      for (const prod of analisis.top_productos) {
        const prodData = productos?.find(
          (p) => p.nombre === prod.nombre
        )
        if (prodData && prodData.stock < prodData.stock_minimo * 1.5) {
          alertas.push({
            producto: prod.nombre,
            stock_actual: prodData.stock,
            stock_minimo: prodData.stock_minimo,
            riesgo: 'alto',
            motivo: `Alto movimiento detectado (${prod.total} uds en ${dias} días). Stock en nivel de riesgo.`,
          })
        }
      }
    }

    return Response.json({
      periodo_dias: dias,
      ...analisis,
      alertas_riesgo: alertas,
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }
}

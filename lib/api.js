import { supabase } from './supabase'
import * as XLSX from 'xlsx'

// ── Helper para registrar logs en Supabase ─────────────────
export async function agregarLog(mensaje, nivel = 'info') {
  await supabase.from('logs').insert({ mensaje, nivel })
}

// ── Configuración (IVA) ──────────────────────────────────────
export const getConfig = async () => {
  const { data, error } = await supabase.from('configuracion').select('*').eq('id', 1).single()
  if (error) {
    // Si la tabla no existe o está vacía, retornar default
    return { iva_porcentaje: 19 }
  }
  return data || { iva_porcentaje: 19 }
}

export const updateConfig = async (iva) => {
  // 1. Obtener IVA antiguo
  const antiguaConf = await getConfig()
  const ivaAntiguo = antiguaConf.iva_porcentaje

  // 2. Actualizar IVA en DB
  const { error } = await supabase
    .from('configuracion')
    .upsert({ id: 1, iva_porcentaje: iva })
  if (error) throw new Error(error.message)
  
  await agregarLog(`IVA actualizado a ${iva}%`)

  // 3. Disparar alerta inteligente si el IVA cambió
  if (ivaAntiguo !== iva) {
    try {
      await fetch('/api/telegram/alerta-iva', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ivaAntiguo, ivaNuevo: iva })
      })
    } catch (err) {
      console.error('Error notificando cambio de IVA:', err)
    }
  }
}

// ── Productos ──────────────────────────────────────────────

// Obtener todos los productos ordenados por nombre
export const getProductos = async () => {
  const { data, error } = await supabase
    .from('productos')
    .select('*')
    .order('nombre', { ascending: true })
  if (error) throw new Error(error.message)
  return data
}

// Crear un nuevo producto
export const crearProducto = async (datos) => {
  const { data, error } = await supabase
    .from('productos')
    .insert({
      nombre:       datos.nombre,
      stock:        datos.stock,
      stock_minimo: datos.stock_minimo
    })
    .select()
    .single()
  if (error) throw new Error(error.message)
  await agregarLog(`Producto creado: "${datos.nombre}" — stock inicial: ${datos.stock}`)
  return data
}

// Actualizar un producto existente por ID
export const actualizarProducto = async (id, datos) => {
  const { error } = await supabase
    .from('productos')
    .update({
      nombre:       datos.nombre,
      stock:        datos.stock,
      stock_minimo: datos.stock_minimo,
      precio:       datos.precio,
      unidad:       datos.unidad
    })
    .eq('id', id)
  if (error) throw new Error(error.message)
  await agregarLog(`Producto actualizado: ID ${id} — "${datos.nombre}"`)
}

// Eliminar un producto por ID
export const eliminarProducto = async (id) => {
  // Guardamos el nombre antes de borrar para el log
  const { data: prod } = await supabase
    .from('productos')
    .select('nombre')
    .eq('id', id)
    .single()

  const { error } = await supabase
    .from('productos')
    .delete()
    .eq('id', id)
  if (error) throw new Error(error.message)
  await agregarLog(`Producto eliminado: "${prod?.nombre ?? id}"`, 'warn')
}

// ── Excel (procesado en el navegador con xlsx) ─────────────

// Subir un archivo Excel: lo leemos en el cliente y guardamos en Supabase
export const subirExcel = async (archivo) => {
  const buffer = await archivo.arrayBuffer()
  const workbook = XLSX.read(buffer)
  const hoja     = workbook.Sheets[workbook.SheetNames[0]]
  // toJSON convierte la hoja en un array de objetos usando la primera fila como encabezados
  const filas    = XLSX.utils.sheet_to_json(hoja, { defval: '' })

  let insertados  = 0
  let actualizados = 0
  const errores   = []

  for (const fila of filas) {
    // Buscamos la columna de nombre de forma flexible
    const nombre = String(
      fila['nombre'] ?? fila['Nombre'] ?? fila['producto'] ?? fila['Producto'] ?? fila['name'] ?? ''
    ).trim()
    const stock        = parseInt(fila['stock'] ?? fila['Stock'] ?? fila['cantidad'] ?? 0)
    const stock_minimo = parseInt(fila['stock_minimo'] ?? fila['Stock_minimo'] ?? fila['minimo'] ?? 5)

    if (!nombre) continue

    // Verificar si ya existe
    const { data: existe } = await supabase
      .from('productos')
      .select('id, stock')
      .ilike('nombre', nombre)
      .single()

    if (existe) {
      // Actualizar stock y mínimo
      await supabase
        .from('productos')
        .update({ stock, stock_minimo })
        .eq('id', existe.id)

      // Registrar movimiento si el stock cambió
      const diferencia = stock - existe.stock
      if (diferencia !== 0) {
        await supabase.from('movimientos').insert({
          producto_id: existe.id,
          tipo:        diferencia > 0 ? 'entrada' : 'salida',
          cantidad:    Math.abs(diferencia)
        })
      }
      actualizados++
    } else {
      const { error } = await supabase
        .from('productos')
        .insert({ nombre, stock, stock_minimo })
      if (error) {
        errores.push(`${nombre}: ${error.message}`)
      } else {
        insertados++
      }
    }
  }

  const nivel = errores.length > 0 ? 'warn' : 'info'
  await agregarLog(
    `ETL Excel completado: ${insertados} insertados, ${actualizados} actualizados, ${errores.length} errores`,
    nivel
  )
  return { insertados, actualizados, errores }
}

// ── Check Stock ────────────────────────────────────────────

// Busca productos con stock menor al mínimo y los registra como advertencia
export const checkStock = async () => {
  // Traemos todos los productos y filtramos en JS comparando stock vs stock_minimo
  const { data: todos } = await supabase.from('productos').select('*')
  const criticos = (todos || []).filter(p => p.stock < p.stock_minimo)

  for (const p of criticos) {
    await agregarLog(
      `Stock bajo: "${p.nombre}" tiene ${p.stock} uds (mínimo: ${p.stock_minimo})`,
      'warn'
    )
  }
  await agregarLog(`Revisión de stock completada — ${criticos.length} productos críticos`)
  return { total_criticos: criticos.length, productos: criticos }
}

// ── Reporte Excel (generado en el cliente) ─────────────────

// Genera y descarga un archivo .xlsx con los productos críticos
export const descargarReporte = async () => {
  const { data: todos } = await supabase.from('productos').select('*')
  const criticos = (todos || []).filter(p => p.stock < p.stock_minimo)

  if (criticos.length === 0) {
    alert('No hay productos críticos para exportar.')
    return
  }

  // Construimos los datos del Excel
  const filas = criticos.map(p => ({
    'Producto':      p.nombre,
    'Stock actual':  p.stock,
    'Stock mínimo':  p.stock_minimo,
    'Faltan':        p.stock_minimo - p.stock,
    'Estado':        'CRÍTICO'
  }))

  const ws = XLSX.utils.json_to_sheet(filas)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Stock Crítico')

  // Descarga directa en el navegador
  const fecha = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  XLSX.writeFile(wb, `reporte_stock_${fecha}.xlsx`)

  await agregarLog(`Reporte generado: ${criticos.length} productos críticos exportados`)
}

// ── Logs ───────────────────────────────────────────────────

// Obtiene los últimos 100 logs ordenados por fecha descendente
export const getLogs = async () => {
  const { data, error } = await supabase
    .from('logs')
    .select('*')
    .order('fecha', { ascending: false })
    .limit(100)
  if (error) throw new Error(error.message)
  return data
}

// Obtiene los logs generados por la IA (nivel 'ai')
export const getAILogs = async () => {
  const { data, error } = await supabase
    .from('logs')
    .select('*')
    .eq('nivel', 'ai')
    .order('fecha', { ascending: false })
    .limit(50)
  if (error) throw new Error(error.message)
  return data
}

// ── Ventas (POS) ───────────────────────────────────────────

export const crearVenta = async (carrito, totalNeto, iva, totalBruto) => {
  // 1. Crear la venta
  const { data: venta, error: errVenta } = await supabase
    .from('ventas')
    .insert({
      total_neto: totalNeto,
      iva: iva,
      total_bruto: totalBruto
    })
    .select()
    .single()
  
  if (errVenta) throw new Error(errVenta.message)

  // 2. Insertar items
  const items = carrito.map(item => ({
    venta_id: venta.id,
    producto_id: item.producto.id,
    cantidad: item.cantidad,
    precio_unitario: item.producto.precio || 0,
    subtotal: item.subtotal
  }))

  const { error: errItems } = await supabase.from('ventas_items').insert(items)
  if (errItems) throw new Error(errItems.message)

  // 3. Validar stock antes de descontar
  for (const item of carrito) {
    const stockActual = Number(item.producto.stock)
    const cantidadSolicitada = Number(item.cantidad)
    if (cantidadSolicitada > stockActual) {
      throw new Error(`Stock insuficiente para "${item.producto.nombre}": disponible ${stockActual}, solicitado ${cantidadSolicitada}`)
    }
  }

  // 4. Descontar stock y registrar movimientos
  for (const item of carrito) {
    const nuevoStock = Number(item.producto.stock) - Number(item.cantidad)
    await supabase.from('productos').update({ stock: nuevoStock }).eq('id', item.producto.id)
    
    await supabase.from('movimientos').insert({
      producto_id: item.producto.id,
      tipo: 'salida',
      cantidad: item.cantidad
    })

    // Alerta de stock crítico en tiempo real (ahora redactada por IA)
    if (nuevoStock <= Number(item.producto.stock_minimo)) {
      try {
        await fetch('/api/telegram/alerta-stock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nombre: item.producto.nombre,
            stock: nuevoStock,
            stock_minimo: item.producto.stock_minimo
          })
        })
      } catch (alertErr) {
        console.error('Error enviando alerta de stock:', alertErr)
      }
    }
  }

  await agregarLog(`Venta registrada: $${totalBruto} (${carrito.length} items)`)
  return venta
}

// Obtener todas las ventas desde una fecha (para el cierre de turno de "hoy")
export const getVentasDia = async () => {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)

  const { data, error } = await supabase
    .from('ventas')
    .select('*, ventas_items(*, productos(nombre))')
    .gte('created_at', hoy.toISOString())
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error fetching ventas:', error)
    return []
  }
  return data
}


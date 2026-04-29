'use client'

import React, { useState, useEffect } from 'react'
import { FileDown, RefreshCw, DollarSign, TrendingUp, AlertTriangle, Send } from 'lucide-react'
import * as api from '@/lib/api'
import * as XLSX from 'xlsx'

export default function CierreTurnoPanel({ productos, onCerrarTurno, usuario, onTriggerAgent }) {
  const [ventas, setVentas] = useState([])
  const [loading, setLoading] = useState(true)
  const [sendingTelegram, setSendingTelegram] = useState(false)

  useEffect(() => {
    cargarVentas()
  }, [])

  const cargarVentas = async () => {
    setLoading(true)
    try {
      const v = await api.getVentasDia()
      setVentas(v || [])
    } catch (error) {
      alert('Error cargando ventas: ' + error.message)
    } finally {
      setLoading(false)
    }
  }

  // Cálculos del reporte
  const totalNeto = ventas.reduce((acc, v) => acc + Number(v.total_neto), 0)
  const totalIva = ventas.reduce((acc, v) => acc + Number(v.iva), 0)
  const totalBruto = ventas.reduce((acc, v) => acc + Number(v.total_bruto), 0)
  const totalItemsVendidos = ventas.reduce((acc, v) => acc + v.ventas_items.reduce((sum, item) => sum + Number(item.cantidad), 0), 0)

  const productosCriticos = productos.filter(p => p.stock < p.stock_minimo)

  const handleDescargarCierre = () => {
    // 1. Hoja de Resumen
    const resumenData = [
      { Metrica: 'Fecha de Reporte', Valor: new Date().toLocaleString() },
      { Metrica: 'Total Ventas (Transacciones)', Valor: ventas.length },
      { Metrica: 'Items Vendidos', Valor: totalItemsVendidos },
      { Metrica: 'Total Neto', Valor: `$${totalNeto.toFixed(2)}` },
      { Metrica: 'Total IVA', Valor: `$${totalIva.toFixed(2)}` },
      { Metrica: 'Total Bruto (Ingresos)', Valor: `$${totalBruto.toFixed(2)}` }
    ]

    // 2. Hoja de Detalle de Ventas
    const detalleData = ventas.flatMap(v =>
      v.ventas_items.map(item => ({
        'ID Venta': v.id.slice(0, 8),
        'Fecha/Hora': new Date(v.created_at).toLocaleString(),
        'Producto': item.productos?.nombre || 'Desconocido',
        'Cantidad': item.cantidad,
        'Precio Unit.': `$${item.precio_unitario}`,
        'Subtotal Neto': `$${item.subtotal}`
      }))
    )

    // 3. Hoja de Stock Actual
    const stockData = productos.map(p => ({
      'Producto': p.nombre,
      'Stock Restante': p.stock,
      'Unidad': p.unidad || 'piezas',
      'Stock Mínimo': p.stock_minimo,
      'Estado': p.stock < p.stock_minimo ? 'CRÍTICO' : 'Normal'
    }))

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumenData), 'Resumen de Caja')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detalleData), 'Detalle Ventas')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockData), 'Inventario Final')

    const fechaStr = new Date().toISOString().split('T')[0]
    XLSX.writeFile(wb, `cierre_turno_${fechaStr}.xlsx`)
  }

  const handleCerrarTurno = async () => {
      // 1. Activar al agente para que procese el cierre visiblemente
      setSendingTelegram(true)
      
      if (onTriggerAgent) {
        onTriggerAgent(
          `[SISTEMA] Cierre de turno solicitado. Cajero: ${usuario || 'Cajero'}. Datos del turno:\n- Transacciones: ${ventas.length}\n- Items vendidos: ${totalItemsVendidos}\n- Total Bruto: $${Math.round(totalBruto)}\n- IVA recaudado: $${Math.round(totalIva)}\n- Total Neto: $${Math.round(totalNeto)}\n- Productos críticos: ${productosCriticos.length > 0 ? productosCriticos.map(p => p.nombre + ' (' + p.stock + '/' + p.stock_minimo + ')').join(', ') : 'Ninguno'}\n\nTu trabajo:\n1. Usa consultar_ventas_turno para obtener contexto adicional (historial, top productos).\n2. Redacta un reporte COMPLETO de cierre integrando todos los montos en tu análisis. Tono: analista financiero directo.\n3. Envía el reporte a Telegram con enviar_telegram.\n4. Registra en insights con prefijo "🤖 ANÁLISIS CIERRE | Cajero: ${usuario || 'N/A'} | $${Math.round(totalBruto)} bruto | ${ventas.length} transacciones".\n5. Confírmame que todo salió bien.`
        )
      }

      setSendingTelegram(false)

      // 2. Descargar el Excel automáticamente
      handleDescargarCierre()

      alert('Turno cerrado. El agente está procesando el reporte y enviándolo a Telegram.')

      // 3. Ejecutar callback para bloquear la UI
      if (onCerrarTurno) {
        onCerrarTurno()
      }
    }

    if (loading) {
      return <div className="flex justify-center py-20"><RefreshCw className="w-8 h-8 animate-spin text-blue-500" /></div>
    }

    return (
      <div className="space-y-6">

        {/* Header y Descarga */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">Cierre de Turno</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">Resumen de ventas del día y estado actual del inventario.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <button
              onClick={handleCerrarTurno}
              disabled={sendingTelegram}
              className="flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg font-bold transition-colors shadow-sm"
            >
              {sendingTelegram ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              {sendingTelegram ? 'Procesando Cierre...' : 'Realizar Cierre de Turno'}
            </button>
          </div>
        </div>

        {/* Tarjetas de Resumen */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
            <div className="flex justify-between items-start mb-2">
              <p className="text-sm font-medium text-gray-500">Total Ingresos Brutos</p>
              <div className="p-2 bg-blue-50 text-blue-600 rounded-lg dark:bg-blue-900/30 dark:text-blue-400"><DollarSign className="w-4 h-4" /></div>
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">${totalBruto.toFixed(2)}</p>
            <p className="text-xs text-gray-500 mt-1">Neto: ${totalNeto.toFixed(2)} / IVA: ${totalIva.toFixed(2)}</p>
          </div>

          <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
            <div className="flex justify-between items-start mb-2">
              <p className="text-sm font-medium text-gray-500">Transacciones</p>
              <div className="p-2 bg-green-50 text-green-600 rounded-lg dark:bg-green-900/30 dark:text-green-400"><FileDown className="w-4 h-4" /></div>
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{ventas.length}</p>
            <p className="text-xs text-gray-500 mt-1">Tickets de venta emitidos hoy</p>
          </div>

          <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
            <div className="flex justify-between items-start mb-2">
              <p className="text-sm font-medium text-gray-500">Items Vendidos</p>
              <div className="p-2 bg-purple-50 text-purple-600 rounded-lg dark:bg-purple-900/30 dark:text-purple-400"><TrendingUp className="w-4 h-4" /></div>
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{totalItemsVendidos}</p>
            <p className="text-xs text-gray-500 mt-1">Unidades/Kg despachados</p>
          </div>

          <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
            <div className="flex justify-between items-start mb-2">
              <p className="text-sm font-medium text-gray-500">Stock Crítico Restante</p>
              <div className="p-2 bg-red-50 text-red-600 rounded-lg dark:bg-red-900/30 dark:text-red-400"><AlertTriangle className="w-4 h-4" /></div>
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{productosCriticos.length}</p>
            <p className="text-xs text-gray-500 mt-1">Productos por debajo del mínimo</p>
          </div>
        </div>

        {/* Historial de Ventas del día */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center bg-gray-50 dark:bg-gray-900">
            <h3 className="font-semibold">Últimas Transacciones</h3>
            <button onClick={cargarVentas} className="text-gray-500 hover:text-blue-500"><RefreshCw className="w-4 h-4" /></button>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700 sticky top-0">
                <tr>
                  <th className="px-6 py-3 font-medium">ID Venta</th>
                  <th className="px-6 py-3 font-medium">Hora</th>
                  <th className="px-6 py-3 font-medium">Items</th>
                  <th className="px-6 py-3 font-medium text-right">Neto</th>
                  <th className="px-6 py-3 font-medium text-right">Total Bruto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {ventas.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-6 py-8 text-center text-gray-500">No hay ventas registradas hoy.</td>
                  </tr>
                ) : ventas.map(v => (
                  <tr key={v.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                    <td className="px-6 py-3 font-mono text-xs text-gray-500">{v.id.slice(0, 8)}</td>
                    <td className="px-6 py-3">{new Date(v.created_at).toLocaleTimeString()}</td>
                    <td className="px-6 py-3 text-gray-600 dark:text-gray-400">
                      {v.ventas_items.length} productos
                    </td>
                    <td className="px-6 py-3 text-right">${v.total_neto}</td>
                    <td className="px-6 py-3 text-right font-medium text-green-600 dark:text-green-400">${v.total_bruto}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    )
  }

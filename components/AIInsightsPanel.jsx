'use client'

import { useState, useEffect } from 'react'
import { Bot, RefreshCw, AlertTriangle, PackageOpen, BarChart2, Sparkles, Clock, PlayCircle } from 'lucide-react'
import * as api from '@/lib/api'

// Parse the type and content from a raw AI log message
function parseLog(log) {
  const msg = log.mensaje || ''
  const fecha = log.fecha ? new Date(log.fecha) : new Date()
  const fechaStr = fecha.toLocaleString('es-CL', {
    timeZone: 'America/Santiago',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })

  if (msg.startsWith('🤖 ANÁLISIS CIERRE')) {
    // Extract parts: 🤖 ANÁLISIS CIERRE | Cajero: X | $Y bruto | Z transacciones | <analysis text>
    const parts = msg.split(' | ')
    const cajero = parts[1]?.replace('Cajero: ', '') || 'N/A'
    const bruto = parts[2] || ''
    const transacciones = parts[3] || ''
    const analisis = parts.slice(4).join(' | ')
    return {
      type: 'cierre',
      icon: BarChart2,
      color: 'blue',
      title: 'Análisis de Cierre de Turno',
      meta: `${cajero} · ${bruto} · ${transacciones}`,
      body: analisis,
      fecha: fechaStr,
    }
  }

  if (msg.startsWith('🚨 ALERTA STOCK')) {
    const parts = msg.split(' | ')
    const producto = parts[1]?.replace('Producto: ', '') || ''
    const body = parts.slice(2).join(' | ') || parts[1] || ''
    return {
      type: 'alerta',
      icon: AlertTriangle,
      color: 'red',
      title: 'Alerta de Stock Crítico',
      meta: producto !== body ? producto : 'Alerta',
      body: body,
      fecha: fechaStr,
    }
  }

  if (msg.startsWith('📦 FACTURA PROCESADA')) {
    const parts = msg.split(' | ')
    const resumen = parts[1] || ''
    const body = parts.slice(2).join(' | ') || parts[1] || ''
    return {
      type: 'factura',
      icon: PackageOpen,
      color: 'green',
      title: 'Factura Procesada con IA',
      meta: resumen !== body ? resumen : 'Factura',
      body: body,
      fecha: fechaStr,
    }
  }

  if (msg.startsWith('🤖 CAMBIO DE IVA')) {
    const parts = msg.split(' | ')
    const meta = parts[1] || ''
    const body = parts.slice(2).join(' | ') || parts[1] || ''
    return {
      type: 'config',
      icon: Sparkles,
      color: 'purple',
      title: 'Cambio de Impuestos (IVA)',
      meta: meta !== body ? meta : '',
      body: body,
      fecha: fechaStr,
    }
  }

  if (msg.startsWith('🟢 INICIO TURNO')) {
    const parts = msg.split(' | ')
    const cajero = parts[1]?.replace('Cajero: ', '') || ''
    const body = parts.slice(2).join(' | ') || parts[1] || ''
    return {
      type: 'inicio',
      icon: PlayCircle,
      color: 'emerald',
      title: 'Inicio de Turno',
      meta: cajero,
      body: body,
      fecha: fechaStr,
    }
  }

  // Generic fallback
  return {
    type: 'info',
    icon: Sparkles,
    color: 'purple',
    title: 'Actividad de IA',
    meta: '',
    body: msg,
    fecha: fechaStr,
  }
}

const COLOR_MAP = {
  blue: {
    bg: 'bg-blue-50 dark:bg-blue-950/30',
    border: 'border-blue-200 dark:border-blue-800',
    icon: 'bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400',
    badge: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500',
  },
  red: {
    bg: 'bg-red-50 dark:bg-red-950/30',
    border: 'border-red-200 dark:border-red-800',
    icon: 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400',
    badge: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
    dot: 'bg-red-500',
  },
  green: {
    bg: 'bg-green-50 dark:bg-green-950/30',
    border: 'border-green-200 dark:border-green-800',
    icon: 'bg-green-100 dark:bg-green-900/50 text-green-600 dark:text-green-400',
    badge: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
    dot: 'bg-green-500',
  },
  purple: {
    bg: 'bg-purple-50 dark:bg-purple-950/30',
    border: 'border-purple-200 dark:border-purple-800',
    icon: 'bg-purple-100 dark:bg-purple-900/50 text-purple-600 dark:text-purple-400',
    badge: 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300',
    dot: 'bg-purple-500',
  },
  emerald: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/30',
    border: 'border-emerald-200 dark:border-emerald-800',
    icon: 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400',
    badge: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
}

function InsightCard({ log, isFirst }) {
  const parsed = parseLog(log)
  const c = COLOR_MAP[parsed.color]
  const Icon = parsed.icon
  const [expanded, setExpanded] = useState(isFirst)

  return (
    <div className={`relative border rounded-xl overflow-hidden transition-all ${c.bg} ${c.border}`}>
      {/* Timeline dot */}
      <div className={`absolute left-0 top-6 w-1 h-full ${c.dot} opacity-30`} />

      <div
        className="flex items-start gap-3 p-4 cursor-pointer"
        onClick={() => setExpanded(e => !e)}
      >
        <div className={`p-2 rounded-lg shrink-0 ${c.icon}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-gray-800 dark:text-gray-100">{parsed.title}</span>
            {parsed.meta && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${c.badge}`}>{parsed.meta}</span>
            )}
          </div>
          <div className="flex items-center gap-1 mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            <Clock className="w-3 h-3" />
            {parsed.fecha}
          </div>
          {!expanded && parsed.body && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 line-clamp-1">{parsed.body}</p>
          )}
        </div>
        <span className="text-gray-400 text-xs shrink-0 pt-0.5">{expanded ? '▲' : '▼'}</span>
      </div>

      {expanded && parsed.body && (
        <div className="px-4 pb-4 ml-11">
          <div className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
            {parsed.body}
          </div>
        </div>
      )}
    </div>
  )
}

export default function AIInsightsPanel() {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  const cargarLogs = async () => {
    setLoading(true)
    try {
      const data = await api.getAILogs()
      setLogs(data || [])
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { cargarLogs() }, [])

  const filteredLogs = logs.filter(log => {
    if (filter === 'all') return true
    const msg = log.mensaje || ''
    if (filter === 'cierre') return msg.startsWith('🤖')
    if (filter === 'alerta') return msg.startsWith('🚨')
    if (filter === 'factura') return msg.startsWith('📦')
    return true
  })

  const countByType = {
    cierre: logs.filter(l => (l.mensaje || '').startsWith('🤖 ANÁLISIS CIERRE')).length,
    alerta: logs.filter(l => (l.mensaje || '').startsWith('🚨')).length,
    factura: logs.filter(l => (l.mensaje || '').startsWith('📦')).length,
    config: logs.filter(l => (l.mensaje || '').startsWith('🤖 CAMBIO')).length,
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Bot className="w-5 h-5 text-indigo-500" />
            Monitor de Actividad de IA
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            Aquí puedes ver cada decisión y análisis que realizó el Agente automáticamente.
          </p>
        </div>
        <button
          onClick={cargarLogs}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-2 text-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-4 text-center">
          <BarChart2 className="w-5 h-5 mx-auto mb-1 text-blue-500" />
          <p className="text-2xl font-bold text-blue-700 dark:text-blue-300">{countByType.cierre}</p>
          <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">Análisis de Cierre</p>
        </div>
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl p-4 text-center">
          <AlertTriangle className="w-5 h-5 mx-auto mb-1 text-red-500" />
          <p className="text-2xl font-bold text-red-700 dark:text-red-300">{countByType.alerta}</p>
          <p className="text-xs text-red-600 dark:text-red-400 font-medium">Alertas de Stock</p>
        </div>
        <div className="bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded-xl p-4 text-center">
          <PackageOpen className="w-5 h-5 mx-auto mb-1 text-green-500" />
          <p className="text-2xl font-bold text-green-700 dark:text-green-300">{countByType.factura}</p>
          <p className="text-xs text-green-600 dark:text-green-400 font-medium">Facturas Procesadas</p>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 flex-wrap">
        {[
          { key: 'all', label: 'Todos', count: logs.length },
          { key: 'alerta', label: '🚨 Alertas', count: countByType.alerta },
          { key: 'cierre', label: '🤖 Cierres', count: countByType.cierre },
          { key: 'factura', label: '📦 Facturas', count: countByType.factura },
        ].map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5 ${
              filter === f.key
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            {f.label}
            <span className={`text-xs px-1.5 py-0.5 rounded-full ${filter === f.key ? 'bg-indigo-500' : 'bg-gray-100 dark:bg-gray-700'}`}>
              {f.count}
            </span>
          </button>
        ))}
      </div>

      {/* Feed */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400">
          <RefreshCw className="w-8 h-8 animate-spin mb-3" />
          <p className="text-sm">Cargando actividad de IA...</p>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
          <Sparkles className="w-12 h-12 mb-3 opacity-30" />
          <p className="font-medium text-gray-500">Sin actividad de IA registrada</p>
          <p className="text-sm text-gray-400 mt-1">
            Las acciones del agente aparecerán aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLogs.map((log, i) => (
            <InsightCard key={log.id || i} log={log} isFirst={i === 0} />
          ))}
        </div>
      )}
    </div>
  )
}

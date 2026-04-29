'use client'

import { useChat } from '@ai-sdk/react'
import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from 'react'
import {
  Bot, X, Send, Minimize2, Maximize2, Trash2,
  CheckCircle, XCircle, AlertTriangle, TrendingUp, Zap
} from 'lucide-react'

// ── Componente: Tabla de Reconciliación ────────────────────────────────────
function ReconciliacionCard({ data, onConfirmar }) {
  const { resultados, resumen } = data
  return (
    <div className="mt-2 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl overflow-hidden text-xs">
      <div className="bg-blue-600 text-white px-3 py-2 flex items-center gap-2 font-medium">
        <Zap className="w-3.5 h-3.5" />
        Reconciliación de Productos
      </div>
      <div className="p-3 space-y-2">
        <div className="flex gap-3 text-xs mb-3">
          <span className="text-green-700 dark:text-green-400 font-medium">✅ {resumen.identificados_exacto} exactos</span>
          <span className="text-yellow-700 dark:text-yellow-400 font-medium">⚠️ {resumen.requieren_confirmacion} ambiguos</span>
          <span className="text-red-700 dark:text-red-400 font-medium">❌ {resumen.sin_coincidencia} sin match</span>
        </div>
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300">
              <th className="pb-1 pr-2">Input</th>
              <th className="pb-1 pr-2">Match encontrado</th>
              <th className="pb-1 text-right">Confianza</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-100 dark:divide-blue-900">
            {resultados.map((r, i) => {
              const top = r.match_exacto ?? r.candidatos[0]
              const conf = top ? Math.round(top.similitud * 100) : 0
              return (
                <tr key={i} className="text-gray-700 dark:text-gray-300">
                  <td className="py-1.5 pr-2 font-medium">{r.input}</td>
                  <td className="py-1.5 pr-2">
                    {r.sin_coincidencia ? (
                      <span className="text-red-500">Sin coincidencia</span>
                    ) : (
                      <span className={r.match_exacto ? 'text-green-600 dark:text-green-400' : 'text-yellow-600 dark:text-yellow-400'}>
                        {top?.nombre}
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 text-right">
                    {!r.sin_coincidencia && (
                      <span className={`px-1.5 py-0.5 rounded font-bold text-white ${conf >= 85 ? 'bg-green-500' : conf >= 60 ? 'bg-yellow-500' : 'bg-red-500'}`}>
                        {conf}%
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {onConfirmar && resumen.identificados_exacto > 0 && (
          <button
            onClick={() => onConfirmar(resultados)}
            className="mt-2 w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
          >
            <CheckCircle className="w-3.5 h-3.5" /> Confirmar y actualizar stock
          </button>
        )}
      </div>
    </div>
  )
}

// ── Componente: Tabla de Tendencias ────────────────────────────────────────
function TendenciasCard({ data }) {
  if (!data.datos_disponibles && data.mensaje) {
    return (
      <div className="mt-2 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl p-3 text-xs text-purple-700 dark:text-purple-300">
        <TrendingUp className="w-3.5 h-3.5 inline mr-1" />
        {data.mensaje}
      </div>
    )
  }

  const dias = data.distribucion_por_dia ?? {}
  const maxVal = Math.max(...Object.values(dias), 1)

  return (
    <div className="mt-2 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl overflow-hidden text-xs">
      <div className="bg-purple-600 text-white px-3 py-2 flex items-center gap-2 font-medium">
        <TrendingUp className="w-3.5 h-3.5" />
        Análisis de Tendencias — {data.periodo_analizado}
      </div>
      <div className="p-3 space-y-3">
        {/* Gráfico de barras por día */}
        {Object.keys(dias).length > 0 && (
          <div>
            <p className="text-purple-700 dark:text-purple-300 font-medium mb-2">Salidas por día de la semana:</p>
            <div className="space-y-1.5">
              {Object.entries(dias)
                .sort((a, b) => b[1] - a[1])
                .map(([dia, val]) => (
                  <div key={dia} className="flex items-center gap-2">
                    <span className="w-16 text-gray-600 dark:text-gray-400 shrink-0">{dia.slice(0, 3)}</span>
                    <div className="flex-1 bg-purple-100 dark:bg-purple-900/40 rounded-full h-4 overflow-hidden">
                      <div
                        className="h-full bg-purple-500 dark:bg-purple-400 rounded-full transition-all"
                        style={{ width: `${(val / maxVal) * 100}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-gray-700 dark:text-gray-300 font-bold">{val}</span>
                  </div>
                ))}
            </div>
            {data.patron_claro && data.dia_pico && (
              <p className="mt-2 text-purple-700 dark:text-purple-400 font-medium">
                ⚡ Pico claro: <strong>{data.dia_pico.dia}</strong> ({data.factor_pico}x el promedio)
              </p>
            )}
          </div>
        )}

        {/* Alertas de riesgo */}
        {data.alertas_riesgo?.length > 0 && (
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-2">
            <p className="text-red-700 dark:text-red-400 font-medium mb-1 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Riesgo de quiebre de stock:
            </p>
            {data.alertas_riesgo.map((a, i) => (
              <div key={i} className="text-red-600 dark:text-red-400">
                • <strong>{a.producto}</strong>: {a.stock_actual} uds restantes
                {a.dias_restantes_estimados !== undefined && ` (~${a.dias_restantes_estimados} días)`}
              </div>
            ))}
          </div>
        )}

        {/* Top productos */}
        {data.top_5_productos_mas_movidos?.length > 0 && (
          <div>
            <p className="text-purple-700 dark:text-purple-300 font-medium mb-1">Top productos:</p>
            {data.top_5_productos_mas_movidos.map((p, i) => (
              <div key={i} className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>{i + 1}. {p.producto}</span>
                <span className="font-bold text-purple-600 dark:text-purple-400">{p.total_salidas} uds</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Componente: Tabla de Precios (Previsualización) ────────────────────────
function PreciosCard({ data, onConfirmar, onCancelar }) {
  const [aplicado, setAplicado] = useState(false)

  const handleConfirmar = async () => {
    setAplicado(true)
    if (onConfirmar) onConfirmar(data.cambios_pendientes)
  }

  return (
    <div className="mt-2 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 rounded-xl overflow-hidden text-xs">
      <div className="bg-orange-600 text-white px-3 py-2 flex items-center gap-2 font-medium">
        <AlertTriangle className="w-3.5 h-3.5" />
        Previsualización — {data.porcentaje_aplicado} en precios
      </div>
      <div className="p-3 space-y-2">
        <p className="text-orange-700 dark:text-orange-300">
          Criterio: <strong>{data.criterio}</strong> · {data.total_afectados} producto(s) afectado(s)
        </p>
        {data.tabla_previa?.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-orange-200 dark:border-orange-800 text-orange-700 dark:text-orange-300">
                  <th className="pb-1 pr-2">Producto</th>
                  <th className="pb-1 pr-2 text-right">Antes</th>
                  <th className="pb-1 pr-2 text-right">Después</th>
                  <th className="pb-1 text-right">Diferencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100 dark:divide-orange-900">
                {data.tabla_previa.map((p) => (
                  <tr key={p.id} className="text-gray-700 dark:text-gray-300">
                    <td className="py-1.5 pr-2 truncate max-w-[100px]" title={p.nombre}>{p.nombre}</td>
                    <td className="py-1.5 pr-2 text-right text-gray-500">${p.precio_actual?.toFixed(2)}</td>
                    <td className="py-1.5 pr-2 text-right font-bold text-green-600 dark:text-green-400">${p.precio_nuevo?.toFixed(2)}</td>
                    <td className="py-1.5 text-right text-orange-600 dark:text-orange-400">+${p.diferencia?.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.sin_precio_configurado?.length > 0 && (
          <p className="text-gray-500 dark:text-gray-400">
            ⚠️ Sin precio configurado: {data.sin_precio_configurado.join(', ')}
          </p>
        )}
        {!aplicado && data.total_afectados > 0 && (
          <div className="flex gap-2 mt-2">
            <button
              onClick={handleConfirmar}
              className="flex-1 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1"
            >
              <CheckCircle className="w-3.5 h-3.5" /> Confirmar y aplicar
            </button>
            <button
              onClick={onCancelar}
              className="flex-1 py-1.5 bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 rounded-lg font-medium transition-colors flex items-center justify-center gap-1"
            >
              <XCircle className="w-3.5 h-3.5" /> Cancelar
            </button>
          </div>
        )}
        {aplicado && (
          <p className="text-green-600 dark:text-green-400 font-medium text-center">
            ✅ Cambios enviados. El agente procesará la actualización...
          </p>
        )}
      </div>
    </div>
  )
}

// ── Render inteligente de mensajes ─────────────────────────────────────────
function MensajeContenido({ content, toolInvocations, onConfirmarPrecios, onConfirmarReconciliacion }) {
  // Buscar tool calls en los invocations del mensaje
  const reconciliacion = toolInvocations?.find(
    (t) => t.toolName === 'reconciliar_productos' && t.state === 'result'
  )
  const tendencias = toolInvocations?.find(
    (t) => t.toolName === 'analizar_tendencias' && t.state === 'result'
  )
  const precios = toolInvocations?.find(
    (t) => t.toolName === 'previsualizar_precios' && t.state === 'result'
  )
  const preciosAplicados = toolInvocations?.find(
    (t) => t.toolName === 'aplicar_precios' && t.state === 'result'
  )

  return (
    <div>
      {/* Texto del agente con soporte básico de markdown */}
      {content && (
        <div className="space-y-0.5">
          {content.split('\n').map((line, i) => {
            // Negritas **texto**
            const withBold = line.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            return (
              <p
                key={i}
                className={i > 0 ? 'mt-1' : ''}
                dangerouslySetInnerHTML={{ __html: withBold || '&nbsp;' }}
              />
            )
          })}
        </div>
      )}

      {/* Tool Cards enriquecidas */}
      {reconciliacion && (
        <ReconciliacionCard
          data={reconciliacion.result}
          onConfirmar={onConfirmarReconciliacion}
        />
      )}
      {tendencias && <TendenciasCard data={tendencias.result} />}
      {precios && !preciosAplicados && (
        <PreciosCard
          data={precios.result}
          onConfirmar={onConfirmarPrecios}
          onCancelar={() => {}}
        />
      )}
      {preciosAplicados && (
        <div className="mt-2 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded-xl p-3 text-xs text-green-700 dark:text-green-400 font-medium">
          <CheckCircle className="w-3.5 h-3.5 inline mr-1" />
          {preciosAplicados.result?.mensaje}
        </div>
      )}
    </div>
  )
}

// ── Componente Principal: AgentChat ────────────────────────────────────────
const AgentChat = forwardRef(function AgentChat({ inventarioContext }, ref) {
  const [isOpen, setIsOpen] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)
  const messagesEndRef = useRef(null)

  const { messages, input, handleInputChange, handleSubmit, isLoading, setMessages, append } =
    useChat({
      api: '/api/chat',
      body: { context: inventarioContext },
      initialMessages: [
        {
          id: 'welcome',
          role: 'assistant',
          content: `¡Hola! Soy **InventBot** 🤖, tu agente de inventario inteligente.\n\nSoy el cerebro central del sistema. Puedo:\n• 🔍 Reconciliar facturas con tu inventario\n• 📊 Detectar patrones de venta y alertarte\n• 💰 Calcular y aplicar cambios de precios\n• 📩 Enviar reportes a Telegram directamente\n\n${
            inventarioContext?.totalCriticos > 0
              ? `⚠️ Tengo **${inventarioContext.totalCriticos} alerta(s) activa(s)** de stock crítico.`
              : '✅ Todo el stock parece estar en orden.'
          }\n\n¿Qué necesitas hoy?`,
        },
      ],
    })

  // Exponer método para que componentes externos puedan activar al agente
  useImperativeHandle(ref, () => ({
    triggerAgent: (message) => {
      setIsOpen(true)
      setIsMinimized(false)
      append({ role: 'user', content: message })
    },
  }))

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleClear = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: `¡Hola de nuevo! ¿En qué te puedo ayudar? 🤖`,
      },
    ])
  }

  // Confirmación de precios: envía mensaje al agente para que ejecute aplicar_precios
  const handleConfirmarPrecios = (cambios) => {
    append({
      role: 'user',
      content: `Confirmo. Aplica los cambios de precio para los ${cambios.length} productos de la previsualización anterior.`,
    })
  }

  // Confirmación de reconciliación: envía nota al agente
  const handleConfirmarReconciliacion = (resultados) => {
    const exactos = resultados.filter((r) => r.match_exacto)
    const texto = exactos
      .map(
        (r) =>
          `${r.input} → ${r.match_exacto.nombre} (${r.cantidad ? `${r.cantidad} unidades` : 'sin cantidad especificada'})`
      )
      .join('\n')
    append({
      role: 'user',
      content: `Confirmo las coincidencias. Actualiza el stock para:\n${texto}`,
    })
  }

  // Sugerencias rápidas para demostrar capacidades
  const sugerencias = [
    '¿Hay patrones en mis ventas?',
    'Sube 10% todos los precios de laptops',
    'Recibí 5 Laptop HP y 3 Mouses',
  ]

  return (
    <>
      {/* Botón flotante */}
      {!isOpen && (
        <button
          id="inventbot-toggle"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-full shadow-2xl transition-all hover:scale-105 active:scale-95"
          title="Abrir InventBot"
        >
          <Bot className="w-5 h-5" />
          <span className="font-medium text-sm">InventBot</span>
          {inventarioContext?.totalCriticos > 0 && (
            <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold animate-pulse">
              {inventarioContext.totalCriticos}
            </span>
          )}
        </button>
      )}

      {/* Panel del chat */}
      {isOpen && (
        <div
          className={`fixed bottom-6 right-6 z-50 bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 flex flex-col transition-all ${
            isMinimized ? 'h-14 w-72' : 'w-[420px] h-[620px]'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 rounded-t-2xl shrink-0">
            <div className="flex items-center gap-2 text-white">
              <Bot className="w-5 h-5" />
              <span className="font-semibold text-sm">InventBot</span>
              <span className="text-blue-200 text-xs">• Agente IA</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={handleClear}
                className="text-blue-200 hover:text-white p-1 rounded transition-colors"
                title="Limpiar historial"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setIsMinimized(!isMinimized)}
                className="text-blue-200 hover:text-white p-1 rounded transition-colors"
                title={isMinimized ? 'Expandir' : 'Minimizar'}
              >
                {isMinimized ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="text-blue-200 hover:text-white p-1 rounded transition-colors"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Cuerpo del chat */}
          {!isMinimized && (
            <>
              {/* Mensajes */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.role === 'assistant' && (
                      <div className="w-7 h-7 bg-gradient-to-br from-blue-100 to-indigo-100 dark:from-blue-900/40 dark:to-indigo-900/40 rounded-full flex items-center justify-center mr-2 shrink-0 mt-0.5 border border-blue-200 dark:border-blue-800">
                        <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      </div>
                    )}
                    <div
                      className={`max-w-[85%] px-3 py-2 rounded-2xl text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-sm'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-bl-sm'
                      }`}
                    >
                      {msg.role === 'assistant' ? (
                        <MensajeContenido
                          content={msg.content}
                          toolInvocations={msg.toolInvocations}
                          onConfirmarPrecios={handleConfirmarPrecios}
                          onConfirmarReconciliacion={handleConfirmarReconciliacion}
                        />
                      ) : (
                        <p>{msg.content}</p>
                      )}
                    </div>
                  </div>
                ))}

                {/* Indicador de carga */}
                {isLoading && (
                  <div className="flex justify-start">
                    <div className="w-7 h-7 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center mr-2 shrink-0">
                      <Bot className="w-4 h-4 text-blue-600 animate-pulse" />
                    </div>
                    <div className="bg-gray-100 dark:bg-gray-800 px-4 py-3 rounded-2xl rounded-bl-sm">
                      <div className="flex gap-1.5 items-center">
                        <span className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Sugerencias rápidas */}
              {messages.length <= 1 && (
                <div className="px-3 pb-2 flex gap-1.5 overflow-x-auto">
                  {sugerencias.map((s, i) => (
                    <button
                      key={i}
                      onClick={() => append({ role: 'user', content: s })}
                      className="shrink-0 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-full text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              {/* Input */}
              <form
                onSubmit={handleSubmit}
                className="p-3 border-t border-gray-200 dark:border-gray-700 flex gap-2 shrink-0"
              >
                <input
                  id="inventbot-input"
                  value={input || ''}
                  onChange={handleInputChange}
                  placeholder="Pregúntale al agente..."
                  disabled={isLoading}
                  className="flex-1 px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-xl bg-transparent focus:ring-2 focus:ring-blue-500 outline-none disabled:opacity-50 dark:text-gray-100"
                />
                <button
                  type="submit"
                  disabled={isLoading || !input?.trim()}
                  className="px-3 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl transition-all"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  )
})

export default AgentChat

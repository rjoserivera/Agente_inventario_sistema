'use client'

import { useState, useRef, useCallback } from 'react'
import {
  Upload, FileImage, CheckCircle, AlertTriangle, Plus,
  Loader2, X, Edit2, Check, ChevronDown, RefreshCw, Trash2
} from 'lucide-react'

// ── Estados posibles de una factura cargada ────────────────────────────────
// idle | uploading | analyzing | verified | applying | done | error

function BadgeEstado({ estado }) {
  const map = {
    confirmado: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    revisar:    'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
    nuevo:      'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  }
  const label = { confirmado: '✓ Identificado', revisar: '⚠ Revisar', nuevo: '+ Nuevo' }
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${map[estado] ?? ''}`}>
      {label[estado] ?? estado}
    </span>
  )
}

// ── Fila editable de producto detectado ────────────────────────────────────
function FilaProducto({ prod, index, onChange, isDone }) {
  const [editando, setEditando] = useState(false)
  const [mostrarAlternativas, setMostrarAlternativas] = useState(false)

  const update = (campo, valor) => onChange(index, { ...prod, [campo]: valor })

  return (
    <tr className={`border-b border-gray-100 dark:border-gray-800 transition-colors ${!prod.seleccionado ? 'opacity-40' : ''}`}>
      {/* Checkbox */}
      <td className="py-3 pl-4 pr-2">
        <input
          type="checkbox"
          checked={prod.seleccionado}
          onChange={(e) => update('seleccionado', e.target.checked)}
          disabled={isDone}
          className="w-4 h-4 rounded accent-blue-600 disabled:opacity-50"
        />
      </td>

      {/* Nombre en factura → nombre en sistema */}
      <td className="py-3 pr-3">
        <div className="text-xs text-gray-400 dark:text-gray-500 mb-0.5">{prod.nombre_factura}</div>
        {editando ? (
          <input
            autoFocus
            value={prod.nombre_sistema ?? prod.nombre_factura}
            onChange={(e) => update('nombre_sistema', e.target.value)}
            onBlur={() => setEditando(false)}
            className="w-full text-sm border border-blue-400 rounded px-2 py-1 bg-white dark:bg-gray-800 outline-none"
          />
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
              {prod.nombre_sistema ?? prod.nombre_factura}
            </span>
            {!isDone && (
              <button onClick={() => setEditando(true)} className="text-gray-400 hover:text-blue-500 transition-colors">
                <Edit2 className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Alternativas */}
        {!isDone && prod.candidatos_alternativos?.length > 0 && (
          <div className="mt-1">
            <button
              onClick={() => setMostrarAlternativas(!mostrarAlternativas)}
              className="text-xs text-blue-500 hover:underline flex items-center gap-0.5"
            >
              {prod.candidatos_alternativos.length} alternativa(s)
              <ChevronDown className={`w-3 h-3 transition-transform ${mostrarAlternativas ? 'rotate-180' : ''}`} />
            </button>
            {mostrarAlternativas && (
              <div className="mt-1 space-y-1">
                {prod.candidatos_alternativos.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      update('id_producto', c.id)
                      update('nombre_sistema', c.nombre)
                      update('stock_actual', c.stock_actual)
                      update('confianza_match', Math.round(c.similitud * 100))
                      update('estado', 'confirmado')
                      update('es_nuevo', false)
                      setMostrarAlternativas(false)
                    }}
                    className="block w-full text-left text-xs px-2 py-1 bg-gray-50 dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded border border-gray-200 dark:border-gray-700 transition-colors"
                  >
                    {c.nombre} ({Math.round(c.similitud * 100)}%)
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </td>

      {/* Cantidad editable */}
      <td className="py-3 pr-3 w-24">
        <input
          type="number"
          min="1"
          value={prod.cantidad}
          onChange={(e) => update('cantidad', parseInt(e.target.value) || 1)}
          disabled={isDone}
          className="w-full text-sm text-center border border-gray-200 dark:border-gray-700 rounded px-2 py-1 bg-transparent focus:border-blue-400 outline-none disabled:opacity-50"
        />
      </td>

      {/* Unidad editable */}
      <td className="py-3 pr-3 w-28">
        <select
          value={prod.unidad}
          onChange={(e) => update('unidad', e.target.value)}
          disabled={isDone}
          className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded px-2 py-1 bg-transparent focus:border-blue-400 outline-none disabled:opacity-50"
        >
          <option value="piezas">Piezas/Unid.</option>
          <option value="kg">Kilos (kg)</option>
          <option value="litros">Litros (l)</option>
          <option value="metros">Metros (m)</option>
          <option value="cajas">Cajas</option>
        </select>
      </td>

      {/* Precio Unitario */}
      <td className="py-3 pr-3 w-28">
        <div className="relative">
          <span className="absolute left-2 top-1.5 text-gray-500 text-sm">$</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={prod.precio_unitario ?? ''}
            onChange={(e) => update('precio_unitario', parseFloat(e.target.value) || null)}
            disabled={isDone}
            placeholder="0.00"
            className="w-full pl-6 text-sm text-right border border-gray-200 dark:border-gray-700 rounded px-2 py-1 bg-transparent focus:border-blue-400 outline-none disabled:opacity-50"
          />
        </div>
      </td>

      {/* Stock actual */}
      <td className="py-3 pr-3 w-20 text-sm text-center text-gray-500 dark:text-gray-400">
        {prod.stock_actual ?? '—'}
      </td>

      {/* Estado match */}
      <td className="py-3 pr-4 w-28">
        <BadgeEstado estado={prod.estado} />
        {prod.confianza_match > 0 && (
          <div className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{prod.confianza_match}% similitud</div>
        )}
      </td>
    </tr>
  )
}

// ── Tarjeta de factura en la galería ──────────────────────────────────────
function TarjetaFactura({ factura, activa, onClick, onEliminar }) {
  const estadoColores = {
    uploading:  'border-blue-300 bg-blue-50 dark:bg-blue-950/20',
    analyzing:  'border-purple-300 bg-purple-50 dark:bg-purple-950/20',
    verified:   'border-green-300 bg-green-50 dark:bg-green-950/20',
    applying:   'border-orange-300 bg-orange-50 dark:bg-orange-950/20',
    done:       'border-green-400 bg-green-50 dark:bg-green-950/20',
    error:      'border-red-300 bg-red-50 dark:bg-red-950/20',
  }

  return (
    <div
      onClick={onClick}
      className={`relative cursor-pointer rounded-xl border-2 overflow-hidden transition-all hover:scale-[1.02] ${estadoColores[factura.estado] ?? 'border-gray-200'} ${activa ? 'ring-2 ring-blue-500' : ''}`}
    >
      {/* Preview imagen */}
      <div className="aspect-[3/4] bg-gray-100 dark:bg-gray-800 overflow-hidden">
        {factura.preview ? (
          <img src={factura.preview} alt="Factura" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <FileImage className="w-10 h-10 text-gray-300" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-2">
        <p className="text-xs font-medium text-gray-700 dark:text-gray-300 truncate">{factura.nombre}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {factura.estado === 'analyzing' && '🔍 Analizando...'}
          {factura.estado === 'verified'  && `✅ ${factura.resultado?.total_detectados ?? 0} productos`}
          {factura.estado === 'done'      && '✓ Aplicado'}
          {factura.estado === 'error'     && '❌ Error'}
          {factura.estado === 'uploading' && '⬆️ Subiendo...'}
        </p>
      </div>

      {/* Indicador de carga */}
      {(factura.estado === 'analyzing' || factura.estado === 'uploading' || factura.estado === 'applying') && (
        <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
        </div>
      )}

      {/* Botón eliminar */}
      <button
        onClick={(e) => { e.stopPropagation(); onEliminar(factura.id) }}
        className="absolute top-2 right-2 bg-white dark:bg-gray-800 rounded-full p-1 shadow hover:bg-red-50 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

// ── Panel de verificación y confirmación ──────────────────────────────────
function PanelVerificacion({ factura, onAplicar, onRechazar, isDone }) {
  const [productos, setProductos] = useState(factura.resultado?.productos ?? [])
  const [aplicando, setAplicando] = useState(false)
  const [resultado, setResultado] = useState(null)

  const handleChange = (index, prodActualizado) => {
    setProductos((prev) => prev.map((p, i) => (i === index ? prodActualizado : p)))
  }

  const handleAplicar = async () => {
    setAplicando(true)
    try {
      const res = await fetch('/api/facturas/aplicar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productos,
          numero_factura: factura.resultado?.numero_factura,
          proveedor: factura.resultado?.proveedor,
        }),
      })
      const data = await res.json()
      setResultado(data)
      if (data.ok) onAplicar(factura.id, data)
    } catch (err) {
      setResultado({ error: err.message })
    } finally {
      setAplicando(false)
    }
  }

  const seleccionados = productos.filter((p) => p.seleccionado).length
  const { confirmados = 0, por_revisar = 0, nuevos = 0 } = factura.resultado?.resumen ?? {}

  return (
    <div className="flex flex-col h-full">
      {/* Header del panel */}
      <div className="p-5 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white text-lg">{factura.nombre}</h3>
            {factura.resultado?.proveedor && (
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                Proveedor: <strong>{factura.resultado.proveedor}</strong>
                {factura.resultado.fecha ? ` · ${factura.resultado.fecha}` : ''}
                {factura.resultado.numero_factura ? ` · N° ${factura.resultado.numero_factura}` : ''}
              </p>
            )}
          </div>
          <div className={`px-3 py-1 rounded-full text-xs font-medium border ${
            factura.resultado?.confianza_lectura === 'alta'
              ? 'bg-green-50 border-green-200 text-green-700 dark:bg-green-950/20 dark:border-green-800 dark:text-green-400'
              : factura.resultado?.confianza_lectura === 'media'
              ? 'bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-950/20 dark:border-yellow-800 dark:text-yellow-400'
              : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950/20 dark:border-red-800 dark:text-red-400'
          }`}>
            Lectura {factura.resultado?.confianza_lectura}
          </div>
        </div>

        {/* Resumen rápido */}
        <div className="flex gap-4 mt-3 text-sm">
          <span className="text-green-600 dark:text-green-400 font-medium">✓ {confirmados} identificados</span>
          <span className="text-yellow-600 dark:text-yellow-400 font-medium">⚠ {por_revisar} a revisar</span>
          <span className="text-blue-600 dark:text-blue-400 font-medium">+ {nuevos} nuevos</span>
        </div>

        {factura.resultado?.notas_ia && (
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 italic">
            💬 IA: {factura.resultado.notas_ia}
          </p>
        )}
      </div>

      {/* Tabla de productos */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800/80 backdrop-blur-sm">
            <tr className="text-left text-xs text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
              <th className="py-3 pl-4 pr-2 w-10">✓</th>
              <th className="py-3 pr-3">Producto (Factura → Sistema)</th>
              <th className="py-3 pr-3 w-24 text-center">Cantidad</th>
              <th className="py-3 pr-3 w-28">Unidad</th>
              <th className="py-3 pr-3 w-28 text-right">Precio Un.</th>
              <th className="py-3 pr-3 w-20 text-center">Stock actual</th>
              <th className="py-3 pr-4 w-28">Match IA</th>
            </tr>
          </thead>
          <tbody>
            {productos.map((prod, i) => (
              <FilaProducto
                key={i}
                prod={prod}
                index={i}
                onChange={handleChange}
                isDone={isDone}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer con acciones */}
      <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
        {isDone ? (
          <div className="text-sm font-medium text-center py-2 rounded-lg bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-400 flex items-center justify-center gap-2">
            <CheckCircle className="w-5 h-5" />
            Inventario actualizado correctamente
          </div>
        ) : resultado ? (
          <div className={`text-sm font-medium text-center py-2 rounded-lg ${
            resultado.ok
              ? 'bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-400'
              : 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400'
          }`}>
            {resultado.mensaje ?? resultado.error}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {seleccionados} de {productos.length} productos seleccionados
            </p>
            <div className="flex gap-2">
              <button
                onClick={onRechazar}
                className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleAplicar}
                disabled={aplicando || seleccionados === 0}
                className="px-5 py-2 text-sm font-medium text-white bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2"
              >
                {aplicando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                {aplicando ? 'Aplicando...' : `Confirmar ${seleccionados} producto(s)`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Componente principal ───────────────────────────────────────────────────
export default function FacturasPanel({ onInventarioActualizado }) {
  const [facturas, setFacturas] = useState([])
  const [facturaActiva, setFacturaActiva] = useState(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)
  const contadorRef = useRef(0)

  const procesarArchivos = useCallback(async (archivos) => {
    const nuevas = Array.from(archivos)
      .filter((f) => f.type.startsWith('image/') || f.type === 'application/pdf')
      .map((archivo) => {
        contadorRef.current++
        return {
          id: contadorRef.current,
          nombre: archivo.name,
          preview: archivo.type.startsWith('image/') ? URL.createObjectURL(archivo) : null,
          archivo,
          estado: 'uploading',
          resultado: null,
        }
      })

    if (nuevas.length === 0) return

    setFacturas((prev) => [...prev, ...nuevas])
    if (!facturaActiva) setFacturaActiva(nuevas[0].id)

    // Analizar cada factura con la IA
    for (const factura of nuevas) {
      setFacturas((prev) =>
        prev.map((f) => f.id === factura.id ? { ...f, estado: 'analyzing' } : f)
      )

      try {
        const formData = new FormData()
        formData.append('factura', factura.archivo)

        const res = await fetch('/api/facturas/analizar', {
          method: 'POST',
          body: formData,
        })
        const data = await res.json()

        if (!res.ok || data.error) {
          setFacturas((prev) =>
            prev.map((f) => f.id === factura.id ? { ...f, estado: 'error', errorMsg: data.error } : f)
          )
        } else {
          setFacturas((prev) =>
            prev.map((f) => f.id === factura.id ? { ...f, estado: 'verified', resultado: data } : f)
          )
          setFacturaActiva(factura.id)
        }
      } catch (err) {
        setFacturas((prev) =>
          prev.map((f) => f.id === factura.id ? { ...f, estado: 'error', errorMsg: err.message } : f)
        )
      }
    }
  }, [facturaActiva])

  const handleDrop = useCallback((e) => {
    e.preventDefault()
    setDragging(false)
    procesarArchivos(e.dataTransfer.files)
  }, [procesarArchivos])

  const handleAplicar = (id, resultado) => {
    setFacturas((prev) =>
      prev.map((f) => f.id === id ? { ...f, estado: 'done' } : f)
    )
    if (onInventarioActualizado) onInventarioActualizado()
  }

  const handleEliminar = (id) => {
    setFacturas((prev) => prev.filter((f) => f.id !== id))
    if (facturaActiva === id) setFacturaActiva(null)
  }

  const facturaActivaObj = facturas.find((f) => f.id === facturaActiva)

  return (
    <div className="flex gap-6 h-[calc(100vh-220px)] min-h-[500px]">
      {/* Panel izquierdo: galería + drop zone */}
      <div className="w-56 shrink-0 flex flex-col gap-4">
        {/* Drop zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed cursor-pointer transition-all text-center min-h-[120px] ${
            dragging
              ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30 scale-[1.02]'
              : 'border-gray-300 dark:border-gray-700 hover:border-blue-400 hover:bg-gray-50 dark:hover:bg-gray-800/50'
          }`}
        >
          <Upload className={`w-7 h-7 ${dragging ? 'text-blue-500' : 'text-gray-400'}`} />
          <p className="text-xs font-medium text-gray-600 dark:text-gray-400">
            {dragging ? 'Suelta aquí' : 'Subir facturas'}
          </p>
          <p className="text-xs text-gray-400 dark:text-gray-500">JPG, PNG, PDF</p>
          <input
            ref={inputRef}
            type="file"
            accept="image/*,.pdf"
            multiple
            className="hidden"
            onChange={(e) => procesarArchivos(e.target.files)}
          />
        </div>

        {/* Galería de facturas */}
        <div className="flex-1 overflow-y-auto space-y-2 group">
          {facturas.length === 0 && (
            <p className="text-xs text-gray-400 dark:text-gray-500 text-center py-4">
              Ninguna factura cargada aún
            </p>
          )}
          {facturas.map((f) => (
            <TarjetaFactura
              key={f.id}
              factura={f}
              activa={f.id === facturaActiva}
              onClick={() => setFacturaActiva(f.id)}
              onEliminar={handleEliminar}
            />
          ))}
        </div>
      </div>

      {/* Panel derecho: verificación */}
      <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden flex flex-col">
        {!facturaActivaObj ? (
          /* Estado vacío */
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center p-8">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-100 to-indigo-100 dark:from-blue-900/30 dark:to-indigo-900/30 flex items-center justify-center">
              <FileImage className="w-9 h-9 text-blue-400" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-700 dark:text-gray-300 text-lg mb-1">
                Sube una factura para comenzar
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 max-w-xs">
                La IA leerá la imagen, identificará los productos y te mostrará una tabla editable para confirmar.
              </p>
            </div>
            <button
              onClick={() => inputRef.current?.click()}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Cargar primera factura
            </button>
          </div>
        ) : facturaActivaObj.estado === 'error' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertTriangle className="w-12 h-12 text-red-400" />
            <h3 className="font-semibold text-red-600 dark:text-red-400">Error al analizar la factura</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">{facturaActivaObj.errorMsg}</p>
            <button
              onClick={() => procesarArchivos([facturaActivaObj.archivo])}
              className="px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <RefreshCw className="w-4 h-4" /> Reintentar
            </button>
          </div>
        ) : facturaActivaObj.estado === 'analyzing' || facturaActivaObj.estado === 'uploading' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
            <div className="relative">
              {facturaActivaObj.preview && (
                <img
                  src={facturaActivaObj.preview}
                  alt="Factura"
                  className="w-40 h-52 object-cover rounded-lg opacity-40"
                />
              )}
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
              </div>
            </div>
            <div>
              <h3 className="font-semibold text-gray-700 dark:text-gray-300">Analizando con IA...</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Leyendo productos y cantidades de la factura
              </p>
            </div>
          </div>
        ) : (
          <PanelVerificacion
            factura={facturaActivaObj}
            onAplicar={handleAplicar}
            onRechazar={() => setFacturaActiva(null)}
            isDone={facturaActivaObj.estado === 'done'}
          />
        )}
      </div>
    </div>
  )
}

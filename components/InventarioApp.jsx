'use client'

import React, { useState, useEffect, useRef } from 'react'
import { Upload, Download, RefreshCw, Plus, Edit2, Trash2, Search, X, Package, AlertTriangle, CheckCircle, Activity, FileText, ScanLine, Lock, Unlock, Bot } from 'lucide-react'
import * as api from '@/lib/api'
import AgentChat from '@/components/AgentChat'
import FacturasPanel from '@/components/FacturasPanel'
import VentasPanel from '@/components/VentasPanel'
import ConfiguracionPanel from '@/components/ConfiguracionPanel'
import CierreTurnoPanel from '@/components/CierreTurnoPanel'
import AIInsightsPanel from '@/components/AIInsightsPanel'

export default function InventarioApp() {
  const [activeTab, setActiveTab] = useState('dashboard')
  const [productos, setProductos] = useState([])
  const [logs, setLogs] = useState([])
  const [cargado, setCargado] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [ivaConfig, setIvaConfig] = useState(19)
  const [turnoAbierto, setTurnoAbierto] = useState(false)
  const [usuarioActivo, setUsuarioActivo] = useState('')
  const [seleccionandoUsuario, setSeleccionandoUsuario] = useState(false)
  const agentRef = useRef(null)
  
  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)
  
  // Form states
  const [formProduct, setFormProduct] = useState({ id: null, nombre: '', stock: 0, stock_minimo: 5 })
  const [fileToUpload, setFileToUpload] = useState(null)

  // Cargar datos iniciales (API)
  useEffect(() => {
    cargarDatos()
    const isAbierto = localStorage.getItem('turnoAbierto') === 'true'
    setTurnoAbierto(isAbierto)
    const usuario = localStorage.getItem('usuarioActivo') || ''
    setUsuarioActivo(usuario)
  }, [])

  const cargarDatos = async () => {
    try {
      setCargado(false)
      const prods = await api.getProductos()
      const ls = await api.getLogs()
      const config = await api.getConfig()
      setProductos(prods || [])
      setLogs(ls || [])
      setIvaConfig(config.iva_porcentaje)
      setCargado(true)
    } catch (error) {
      console.error("Error cargando datos:", error)
      setCargado(true)
    }
  }

  // --- Handlers de acciones (API) ---
  const handleAgregarEditar = async (e) => {
    e.preventDefault()
    try {
      if (formProduct.id) {
        // Editar
        await api.actualizarProducto(formProduct.id, formProduct)
      } else {
        // Crear
        await api.crearProducto(formProduct)
      }
      setIsAddModalOpen(false)
      cargarDatos() // Recargamos para traer logs y productos actualizados
    } catch (error) {
      alert("Error al guardar: " + error.message)
    }
  }

  const handleEliminar = async (id) => {
    if (!confirm('¿Seguro que deseas eliminar este producto?')) return
    try {
      await api.eliminarProducto(id)
      cargarDatos()
    } catch (error) {
      alert("Error al eliminar: " + error.message)
    }
  }

  const handleRevisarStock = async () => {
    try {
      await api.checkStock()
      cargarDatos()
      setActiveTab('alertas')
    } catch (error) {
      alert("Error revisando stock: " + error.message)
    }
  }

  const handleDescargarReporte = () => {
    api.descargarReporte()
  }

  const handleSubirExcel = async (e) => {
    e.preventDefault()
    if (!fileToUpload) return alert("Selecciona un archivo primero")
    try {
      await api.subirExcel(fileToUpload)
      setIsUploadModalOpen(false)
      setFileToUpload(null)
      cargarDatos()
    } catch (error) {
      alert("Error al subir Excel: " + error.message)
    }
  }

  const USUARIOS = ['Maca', 'Rocío', 'Constanza']

  const handleSeleccionarUsuario = (nombre) => {
    setUsuarioActivo(nombre)
    setSeleccionandoUsuario(false)
    handleIniciarTurnoConUsuario(nombre)
  }

  const handleIniciarTurno = () => {
    setSeleccionandoUsuario(true)
  }

  const handleIniciarTurnoConUsuario = async (nombre) => {
    localStorage.setItem('turnoAbierto', 'true')
    localStorage.setItem('usuarioActivo', nombre)
    setTurnoAbierto(true)
    try {
      await api.agregarLog(`Turno iniciado por ${nombre}`)
      cargarDatos()
      // Activar al agente para que anuncie el inicio de turno
      agentRef.current?.triggerAgent(
        `[SISTEMA] El usuario "${nombre}" acaba de iniciar un nuevo turno de trabajo. Tu trabajo:\n1. Usa la herramienta consultar_ventas_turno o revisa el estado del inventario.\n2. Redacta un mensaje motivador de apertura de turno para enviar a Telegram (incluye la hora, el nombre del cajero, y si hay productos críticos menciónalos).\n3. Envía ese mensaje a Telegram usando la herramienta enviar_telegram.\n4. Registra la acción en insights con el prefijo "🟢 INICIO TURNO".\n5. Confírmame que todo salió bien.`
      )
    } catch (e) {
      console.error(e)
    }
  }

  const handleCerrarTurnoLocal = async () => {
    localStorage.setItem('turnoAbierto', 'false')
    localStorage.removeItem('usuarioActivo')
    setTurnoAbierto(false)
    setUsuarioActivo('')
    try {
      await api.agregarLog(`Turno cerrado por ${usuarioActivo || 'Sistema'}`)
      cargarDatos()
    } catch (e) {
      console.error(e)
    }
    setActiveTab('dashboard')
  }

  // --- Helpers de UI ---
  const openEditModal = (prod) => {
    setFormProduct(prod)
    setIsAddModalOpen(true)
  }

  const openAddModal = () => {
    setFormProduct({ id: null, nombre: '', stock: 0, stock_minimo: 5 })
    setIsAddModalOpen(true)
  }

  const filteredProductos = productos.filter(p => p.nombre.toLowerCase().includes(searchTerm.toLowerCase()))
  const criticalProducts = productos.filter(p => parseInt(p.stock) < parseInt(p.stock_minimo))

  if (!cargado) return <div className="flex h-screen items-center justify-center dark:bg-gray-900"><RefreshCw className="animate-spin w-8 h-8 text-blue-500" /></div>

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-sans">
      
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between max-w-7xl mx-auto gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 text-white p-2 rounded-lg">
              <Package className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold">Sistema de Inventario</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setIsUploadModalOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-md text-sm font-medium transition-colors">
              <Upload className="w-4 h-4" /> Subir Excel
            </button>
            <button onClick={handleDescargarReporte} className="flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-md text-sm font-medium transition-colors">
              <Download className="w-4 h-4" /> Generar Reporte
            </button>
            <button onClick={handleRevisarStock} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium transition-colors">
              <RefreshCw className="w-4 h-4" /> Revisar Stock
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6">
        <div className="flex gap-6 max-w-7xl mx-auto overflow-x-auto">
          {[
            ['dashboard','Dashboard'],
            ['ventas','Punto de Venta'],
            ['productos','Productos'],
            ['facturas','Facturas IA'],
            ['configuracion','Precios e IVA'],
            ['cierre','Cierre Turno'],
            ['insights','Insights IA'],
            ['alertas','Alertas'],
            ['logs','Logs']
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`py-4 px-2 font-medium text-sm border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === key 
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400' 
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
              }`}
            >
              {key === 'facturas' && <ScanLine className="w-3.5 h-3.5" />}
              {label}
              {key === 'alertas' && criticalProducts.length > 0 && (
                <span className="bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 py-0.5 px-2 rounded-full text-xs">
                  {criticalProducts.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto p-6">

        {/* FACTURAS IA TAB */}
        {activeTab === 'facturas' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold flex items-center gap-2">
                  <ScanLine className="w-5 h-5 text-blue-500" /> Importar Facturas con IA
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  Sube imágenes o fotos de facturas. La IA detectará los productos y cantidades automáticamente.
                </p>
              </div>
            </div>
            <FacturasPanel onInventarioActualizado={cargarDatos} />
          </div>
        )}

        {/* VENTAS POS TAB */}
        {activeTab === 'ventas' && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              🛒 Punto de Venta (POS)
            </h2>
            {!turnoAbierto ? (
              <div className="bg-white dark:bg-gray-800 p-10 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 text-center">
                <Lock className="w-16 h-16 mx-auto mb-4 text-gray-400" />
                <h3 className="text-xl font-bold mb-2">Turno Cerrado</h3>
                <p className="text-gray-500 dark:text-gray-400 mb-6">Debes iniciar tu turno antes de poder registrar ventas.</p>
                <button onClick={handleIniciarTurno} className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors">
                  <Unlock className="w-5 h-5 inline-block mr-2"/> Iniciar Turno
                </button>
              </div>
            ) : (
              <VentasPanel 
                productos={productos} 
                ivaPorcentaje={ivaConfig}
                onVentaRealizada={cargarDatos} 
              />
            )}
          </div>
        )}

        {/* CONFIGURACION PRECIOS E IVA TAB */}
        {activeTab === 'configuracion' && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              ⚙️ Precios e IVA
            </h2>
            <ConfiguracionPanel 
              productos={productos} 
              ivaActual={ivaConfig}
              onUpdate={cargarDatos} 
            />
          </div>
        )}

        {/* CIERRE TURNO TAB */}
        {activeTab === 'cierre' && (
          <CierreTurnoPanel productos={productos} onCerrarTurno={handleCerrarTurnoLocal} usuario={usuarioActivo} onTriggerAgent={(msg) => agentRef.current?.triggerAgent(msg)} />
        )}

        {/* INSIGHTS IA TAB */}
        {activeTab === 'insights' && (
          <AIInsightsPanel />
        )}

        {/* DASHBOARD TAB */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4">
              <h2 className="text-xl font-semibold">Resumen General</h2>
              {!turnoAbierto ? (
                <button onClick={handleIniciarTurno} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg flex items-center gap-2 transition-colors">
                  <Unlock className="w-4 h-4"/> Iniciar Turno
                </button>
              ) : (
                <span className="px-3 py-1 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full text-sm font-bold flex items-center gap-2">
                  <Unlock className="w-4 h-4"/> Turno Abierto {usuarioActivo ? `— ${usuarioActivo}` : ''}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Total Productos</p>
                    <p className="text-3xl font-bold mt-2">{productos.length}</p>
                  </div>
                  <div className="p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-600 rounded-lg"><Package className="w-5 h-5"/></div>
                </div>
              </div>
              <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Stock Crítico</p>
                    <p className={`text-3xl font-bold mt-2 ${criticalProducts.length > 0 ? 'text-red-600' : 'text-green-600'}`}>
                      {criticalProducts.length}
                    </p>
                  </div>
                  <div className="p-3 bg-red-50 dark:bg-red-900/20 text-red-600 rounded-lg"><AlertTriangle className="w-5 h-5"/></div>
                </div>
              </div>
              <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Stock Normal</p>
                    <p className="text-3xl font-bold mt-2">{productos.length - criticalProducts.length}</p>
                  </div>
                  <div className="p-3 bg-green-50 dark:bg-green-900/20 text-green-600 rounded-lg"><CheckCircle className="w-5 h-5"/></div>
                </div>
              </div>
              <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Últimos Logs</p>
                    <p className="text-3xl font-bold mt-2">{logs.length}</p>
                  </div>
                  <div className="p-3 bg-purple-50 dark:bg-purple-900/20 text-purple-600 rounded-lg"><Activity className="w-5 h-5"/></div>
                </div>
              </div>
            </div>

            {/* Quick Access: AI Insights */}
            <button
              onClick={() => setActiveTab('insights')}
              className="w-full flex items-center gap-4 p-4 bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/30 dark:to-purple-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl hover:from-indigo-100 hover:to-purple-100 dark:hover:from-indigo-950/50 dark:hover:to-purple-950/50 transition-all text-left group"
            >
              <div className="p-3 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-xl group-hover:scale-110 transition-transform">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-indigo-700 dark:text-indigo-300">Ver Actividad del Agente IA</p>
                <p className="text-sm text-indigo-500 dark:text-indigo-400">Análisis de cierres, alertas de stock y facturas procesadas.</p>
              </div>
              <span className="ml-auto text-indigo-400 dark:text-indigo-500 text-lg">→</span>
            </button>
          </div>
        )}

        {/* PRODUCTOS TAB */}
        {activeTab === 'productos' && (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row justify-between gap-4">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input 
                  type="text" 
                  placeholder="Buscar productos..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-gray-50 dark:bg-gray-700 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <button onClick={openAddModal} className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium transition-colors">
                <Plus className="w-4 h-4" /> Agregar Producto
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-600 dark:text-gray-300">
                  <tr>
                    <th className="p-4 font-medium">ID</th>
                    <th className="p-4 font-medium">Producto</th>
                    <th className="p-4 font-medium">Stock</th>
                    <th className="p-4 font-medium">Mínimo</th>
                    <th className="p-4 font-medium">Estado</th>
                    <th className="p-4 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {filteredProductos.length === 0 ? (
                    <tr><td colSpan="6" className="p-8 text-center text-gray-500">No hay productos.</td></tr>
                  ) : filteredProductos.map(p => {
                    const isCritical = parseInt(p.stock) < parseInt(p.stock_minimo)
                    return (
                      <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/20 transition-colors">
                        <td className="p-4 text-gray-500">#{p.id}</td>
                        <td className="p-4 font-medium">{p.nombre}</td>
                        <td className={`p-4 font-bold ${isCritical ? 'text-red-600 dark:text-red-400' : ''}`}>{p.stock}</td>
                        <td className="p-4 text-gray-500">{p.stock_minimo}</td>
                        <td className="p-4">
                          <span className={`px-2 py-1 text-xs rounded-full font-medium ${isCritical ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'}`}>
                            {isCritical ? 'Crítico' : 'Normal'}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button onClick={() => openEditModal(p)} className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-gray-700 rounded transition-colors"><Edit2 className="w-4 h-4"/></button>
                            <button onClick={() => handleEliminar(p.id)} className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-gray-700 rounded transition-colors"><Trash2 className="w-4 h-4"/></button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ALERTAS TAB */}
        {activeTab === 'alertas' && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-500" /> Productos con Stock Crítico
            </h2>
            {criticalProducts.length === 0 ? (
              <div className="bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 p-6 rounded-xl border border-green-200 dark:border-green-800 text-center">
                <CheckCircle className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p className="font-medium">¡Todo en orden! No hay productos con stock crítico.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {criticalProducts.map(p => (
                  <div key={p.id} className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-900/50 p-5 rounded-xl">
                    <h3 className="font-semibold text-red-900 dark:text-red-200 mb-3">{p.nombre}</h3>
                    <div className="flex justify-between items-end">
                      <div>
                        <p className="text-sm text-red-700/80 dark:text-red-400/80 mb-1">Stock Actual vs Mínimo</p>
                        <p className="text-2xl font-bold text-red-700 dark:text-red-400">
                          {p.stock} <span className="text-lg text-red-500 font-normal">/ {p.stock_minimo}</span>
                        </p>
                      </div>
                      <button onClick={() => openEditModal(p)} className="px-3 py-1.5 bg-red-100 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 rounded text-sm font-medium transition-colors">
                        Actualizar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* LOGS TAB */}
        {activeTab === 'logs' && (
          <div className="bg-gray-900 rounded-xl overflow-hidden border border-gray-800 font-mono text-sm shadow-inner">
            <div className="bg-gray-800 p-3 border-b border-gray-700 flex items-center gap-2 text-gray-400">
              <FileText className="w-4 h-4" /> Terminal Output
            </div>
            <div className="p-4 h-[600px] overflow-y-auto space-y-2">
              {logs.length === 0 ? (
                <p className="text-gray-500">No hay registros aún.</p>
              ) : logs.map(log => {
                const colors = {
                  info: 'text-blue-400',
                  warn: 'text-yellow-400',
                  error: 'text-red-400'
                }
                return (
                  <div key={log.id} className="flex gap-4 hover:bg-gray-800/50 p-1 rounded">
                    <span className="text-gray-500 shrink-0">[{new Date(log.fecha).toLocaleString()}]</span>
                    <span className={`${colors[log.nivel] || 'text-gray-300'} uppercase shrink-0 w-12`}>{log.nivel}</span>
                    <span className="text-gray-300 break-all">{log.mensaje}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </main>

      {/* --- MODALS --- */}
      
      {/* Agregar/Editar Producto Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-gray-800 rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h2 className="text-lg font-semibold">{formProduct.id ? 'Editar Producto' : 'Nuevo Producto'}</h2>
              <button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5"/></button>
            </div>
            <form onSubmit={handleAgregarEditar} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Nombre del Producto</label>
                <input 
                  required type="text" 
                  value={formProduct.nombre} 
                  onChange={e => setFormProduct({...formProduct, nombre: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-transparent focus:ring-2 focus:ring-blue-500 outline-none" 
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Stock Actual</label>
                  <input 
                    required type="number" min="0" 
                    value={formProduct.stock} 
                    onChange={e => setFormProduct({...formProduct, stock: parseInt(e.target.value) || 0})}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-transparent focus:ring-2 focus:ring-blue-500 outline-none" 
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Stock Mínimo</label>
                  <input 
                    required type="number" min="0" 
                    value={formProduct.stock_minimo} 
                    onChange={e => setFormProduct({...formProduct, stock_minimo: parseInt(e.target.value) || 0})}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-transparent focus:ring-2 focus:ring-blue-500 outline-none" 
                  />
                </div>
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setIsAddModalOpen(false)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-md transition-colors">Cancelar</button>
                <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors">Guardar Producto</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subir Excel Modal */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-gray-800 rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <h2 className="text-lg font-semibold">Subir Excel de Inventario</h2>
              <button onClick={() => setIsUploadModalOpen(false)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5"/></button>
            </div>
            <form onSubmit={handleSubirExcel} className="p-5 space-y-4">
              <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-8 text-center hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors relative">
                <input 
                  type="file" 
                  accept=".xlsx, .xls, .csv" 
                  onChange={e => setFileToUpload(e.target.files[0])}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" 
                />
                <Upload className="w-10 h-10 mx-auto mb-3 text-gray-400" />
                <p className="text-sm font-medium">{fileToUpload ? fileToUpload.name : 'Arrastra un archivo o haz clic'}</p>
                <p className="text-xs text-gray-500 mt-1">Soporta .xlsx, .xls, .csv</p>
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setIsUploadModalOpen(false)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-md transition-colors">Cancelar</button>
                <button type="submit" disabled={!fileToUpload} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed rounded-md transition-colors">Procesar Archivo</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Selección de Usuario */}
      {seleccionandoUsuario && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold">¿Quién comienza el turno?</h2>
                <p className="text-sm text-gray-500 mt-0.5">Selecciona tu nombre para iniciar</p>
              </div>
              <button onClick={() => setSeleccionandoUsuario(false)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5"/></button>
            </div>
            <div className="p-6 space-y-3">
              {USUARIOS.map(nombre => (
                <button
                  key={nombre}
                  onClick={() => handleSeleccionarUsuario(nombre)}
                  className="w-full py-4 px-5 text-left font-semibold text-lg bg-gray-50 dark:bg-gray-700 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-blue-400 border border-gray-200 dark:border-gray-600 hover:border-blue-300 rounded-xl transition-all flex items-center gap-3"
                >
                  <span className="w-10 h-10 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center font-bold text-base">{nombre[0]}</span>
                  {nombre}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Botón flotante del Agente IA — siempre visible en la esquina inferior derecha */}
      <AgentChat
        ref={agentRef}
        inventarioContext={{
          totalProductos:  productos.length,
          totalCriticos:   criticalProducts.length,
          criticos:        criticalProducts,
        }}
      />

    </div>
  )
}

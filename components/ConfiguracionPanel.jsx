'use client'

import React, { useState } from 'react'
import { Settings, Save, Loader2, DollarSign } from 'lucide-react'
import * as api from '@/lib/api'

export default function ConfiguracionPanel({ productos, ivaActual, onUpdate }) {
  const [iva, setIva] = useState(ivaActual || 19)
  const [isSaving, setIsSaving] = useState(false)
  const [editingPrices, setEditingPrices] = useState({})
  
  const handleSaveIva = async () => {
    setIsSaving(true)
    try {
      await api.updateConfig(iva)
      if (onUpdate) onUpdate()
      alert('Configuración guardada correctamente')
    } catch (error) {
      alert('Error guardando configuración: ' + error.message)
    } finally {
      setIsSaving(false)
    }
  }

  const handlePriceChange = (id, newPrice) => {
    setEditingPrices(prev => ({ ...prev, [id]: newPrice }))
  }

  const handleSavePrice = async (producto) => {
    const newPrice = editingPrices[producto.id]
    if (newPrice === undefined) return
    
    try {
      await api.actualizarProducto(producto.id, { ...producto, precio: parseFloat(newPrice) })
      setEditingPrices(prev => {
        const next = { ...prev }
        delete next[producto.id]
        return next
      })
      if (onUpdate) onUpdate()
    } catch (error) {
      alert('Error actualizando precio: ' + error.message)
    }
  }

  return (
    <div className="space-y-6">
      
      {/* Configuración de IVA */}
      <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 max-w-xl">
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
          <Settings className="w-5 h-5 text-gray-500" /> Parámetros Generales
        </h2>
        
        <div className="flex items-end gap-4">
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Impuesto al Valor Agregado (IVA %)
            </label>
            <input 
              type="number"
              value={iva}
              onChange={(e) => setIva(parseFloat(e.target.value) || 0)}
              className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <button 
            onClick={handleSaveIva}
            disabled={isSaving}
            className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Guardar
          </button>
        </div>
      </div>

      {/* Editor de Precios Rápido */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="p-4 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-green-500" /> Gestor de Precios Rápidos
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Modifica y guarda los precios netos unitarios de tus productos de forma directa.
          </p>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="px-6 py-3 font-medium">Producto</th>
                <th className="px-6 py-3 font-medium">Stock / Unidad</th>
                <th className="px-6 py-3 font-medium text-right">Precio Neto</th>
                <th className="px-6 py-3 font-medium text-right">Precio con IVA ({iva}%)</th>
                <th className="px-6 py-3 font-medium text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {productos.map(p => {
                const currentVal = editingPrices[p.id] !== undefined ? editingPrices[p.id] : (p.precio || 0)
                const isEdited = editingPrices[p.id] !== undefined
                
                return (
                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                    <td className="px-6 py-3 font-medium">{p.nombre}</td>
                    <td className="px-6 py-3 text-gray-500">{p.stock} {p.unidad || 'piezas'}</td>
                    <td className="px-6 py-3 text-right">
                      <div className="relative inline-block w-28">
                        <span className="absolute left-2 top-1.5 text-gray-500 text-sm">$</span>
                        <input
                          type="number"
                          step="0.01"
                          value={currentVal}
                          onChange={(e) => handlePriceChange(p.id, e.target.value)}
                          className={`w-full pl-6 pr-2 py-1 border rounded bg-transparent focus:ring-1 outline-none text-right ${
                            isEdited 
                              ? 'border-yellow-400 focus:border-yellow-500 focus:ring-yellow-500 bg-yellow-50 dark:bg-yellow-900/20' 
                              : 'border-gray-200 dark:border-gray-700 focus:border-blue-500 focus:ring-blue-500'
                          }`}
                        />
                      </div>
                    </td>
                    <td className="px-6 py-3 text-right text-gray-500">
                      ${(Number(currentVal) * (1 + iva/100)).toFixed(2)}
                    </td>
                    <td className="px-6 py-3 text-center">
                      {isEdited && (
                        <button 
                          onClick={() => handleSavePrice(p)}
                          className="px-3 py-1 bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50 rounded text-xs font-medium transition-colors"
                        >
                          Guardar
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

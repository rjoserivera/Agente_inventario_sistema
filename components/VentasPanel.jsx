'use client'

import React, { useState, useEffect, useRef } from 'react'
import { Search, ShoppingCart, Plus, Minus, Trash2, CheckCircle, FileText, Loader2 } from 'lucide-react'
import * as api from '@/lib/api'

export default function VentasPanel({ productos, onVentaRealizada, ivaPorcentaje }) {
  const [searchTerm, setSearchTerm] = useState('')
  const [carrito, setCarrito] = useState([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [showSuccess, setShowSuccess] = useState(false)
  
  // Filtrado de productos basado en el término de búsqueda
  const filteredProducts = searchTerm.trim() === '' ? [] : productos.filter(p => 
    p.nombre.toLowerCase().includes(searchTerm.toLowerCase())
  ).slice(0, 10) // Mostrar máximo 10 sugerencias

  const addToCart = (producto) => {
    if (producto.stock <= 0) {
      alert('¡Atención! Este producto no tiene stock.')
    }
    
    setCarrito(prev => {
      const exists = prev.find(item => item.producto.id === producto.id)
      if (exists) {
        return prev.map(item => 
          item.producto.id === producto.id 
            ? { ...item, cantidad: item.cantidad + 1, subtotal: (item.cantidad + 1) * (producto.precio || 0) } 
            : item
        )
      }
      return [...prev, { producto, cantidad: 1, subtotal: producto.precio || 0 }]
    })
    setSearchTerm('')
  }

  const updateQuantity = (id, delta) => {
    setCarrito(prev => prev.map(item => {
      if (item.producto.id === id) {
        const newQty = Math.max(1, item.cantidad + delta)
        return { ...item, cantidad: newQty, subtotal: newQty * (item.producto.precio || 0) }
      }
      return item
    }))
  }

  const removeFromCart = (id) => {
    setCarrito(prev => prev.filter(item => item.producto.id !== id))
  }

  const handleCheckout = async () => {
    if (carrito.length === 0) return
    setIsProcessing(true)
    try {
      await api.crearVenta(carrito, totalNeto, totalIva, totalBruto)
      setCarrito([])
      setShowSuccess(true)
      setTimeout(() => setShowSuccess(false), 3000)
      if (onVentaRealizada) onVentaRealizada()
    } catch (error) {
      alert("Error al procesar la venta: " + error.message)
    } finally {
      setIsProcessing(false)
    }
  }

  const totalNeto = carrito.reduce((acc, item) => acc + item.subtotal, 0)
  const totalIva = totalNeto * (ivaPorcentaje / 100)
  const totalBruto = totalNeto + totalIva

  return (
    <div className="flex flex-col md:flex-row gap-6 h-[calc(100vh-200px)] min-h-[500px]">
      
      {/* Columna Izquierda: Buscador de Productos */}
      <div className="flex-1 flex flex-col gap-4">
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold mb-3 flex items-center gap-2">
            <Search className="w-5 h-5 text-blue-500" />
            Buscar Producto
          </h2>
          <div className="relative">
            <input
              type="text"
              autoFocus
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Escribe el nombre o código del producto..."
              className="w-full pl-10 pr-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-lg focus:ring-2 focus:ring-blue-500 outline-none"
            />
            <Search className="absolute left-3 top-3.5 w-5 h-5 text-gray-400" />
          </div>

          {/* Resultados Autocomplete */}
          {searchTerm && (
            <div className="mt-2 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden max-h-80 overflow-y-auto">
              {filteredProducts.length === 0 ? (
                <div className="p-4 text-center text-gray-500">No se encontraron productos.</div>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredProducts.map(p => (
                    <li 
                      key={p.id}
                      onClick={() => addToCart(p)}
                      className="p-3 hover:bg-blue-50 dark:hover:bg-blue-900/30 cursor-pointer flex justify-between items-center transition-colors"
                    >
                      <div>
                        <p className="font-medium">{p.nombre}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Stock: {p.stock} {p.unidad || 'u'}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-blue-600 dark:text-blue-400">${p.precio || 0}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Columna Derecha: Carrito de Compras */}
      <div className="w-full md:w-96 flex flex-col bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="p-4 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-blue-500" />
            Carrito de Venta
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {carrito.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400 gap-3">
              <ShoppingCart className="w-12 h-12 opacity-50" />
              <p>El carrito está vacío</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {carrito.map(item => (
                <li key={item.producto.id} className="flex gap-3 items-center border-b border-gray-100 dark:border-gray-800 pb-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{item.producto.nombre}</p>
                    <p className="text-xs text-gray-500">${item.producto.precio || 0} x {item.cantidad}</p>
                  </div>
                  
                  {/* Controles de cantidad */}
                  <div className="flex items-center gap-2">
                    <button onClick={() => updateQuantity(item.producto.id, -1)} className="p-1 bg-gray-100 dark:bg-gray-700 rounded hover:bg-gray-200 dark:hover:bg-gray-600">
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-sm font-medium w-6 text-center">{item.cantidad}</span>
                    <button onClick={() => updateQuantity(item.producto.id, 1)} className="p-1 bg-gray-100 dark:bg-gray-700 rounded hover:bg-gray-200 dark:hover:bg-gray-600">
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  
                  <div className="font-semibold text-sm w-16 text-right">${item.subtotal}</div>
                  
                  <button onClick={() => removeFromCart(item.producto.id)} className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Totales y Cobrar */}
        <div className="p-4 bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
          <div className="space-y-2 mb-4 text-sm">
            <div className="flex justify-between text-gray-600 dark:text-gray-400">
              <span>Neto</span>
              <span>${totalNeto.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-gray-600 dark:text-gray-400">
              <span>IVA ({ivaPorcentaje}%)</span>
              <span>${totalIva.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold text-gray-900 dark:text-white pt-2 border-t border-gray-200 dark:border-gray-700">
              <span>Total a Cobrar</span>
              <span>${totalBruto.toFixed(2)}</span>
            </div>
          </div>
          
          {showSuccess ? (
            <div className="w-full py-3 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded-lg flex items-center justify-center gap-2 font-medium">
              <CheckCircle className="w-5 h-5" /> Venta Completada
            </div>
          ) : (
            <button 
              onClick={handleCheckout}
              disabled={carrito.length === 0 || isProcessing}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white rounded-lg font-medium text-lg flex items-center justify-center gap-2 transition-colors"
            >
              {isProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
              {isProcessing ? 'Procesando...' : 'Completar Venta'}
            </button>
          )}
        </div>
      </div>
      
    </div>
  )
}

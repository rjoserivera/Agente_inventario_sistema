import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText, tool } from 'ai'
import { z } from 'zod'

const v0 = createOpenAI({
  apiKey: process.env.V0_API_TOKEN,
  baseURL: 'https://api.v0.dev/v1',
})

export async function POST(request) {
  try {
    const data = await request.json()
    const { nombre, stock, stock_minimo, usuario } = data || {}

    const botToken = process.env.TELEGRAM_BOT_TOKEN
    const chatId = process.env.TELEGRAM_CHAT_ID

    if (!botToken || !chatId || botToken === 'TU_TOKEN_AQUI') {
      return NextResponse.json(
        { success: false, error: 'Configuración de Telegram incompleta.' },
        { status: 400 }
      )
    }

    // Pre-fetch historial del producto
    let historial = {}
    try {
      const { data: productos } = await supabase
        .from('productos')
        .select('id, nombre, stock, stock_minimo, precio')
        .ilike('nombre', `%${nombre}%`)
        .limit(1)

      if (productos && productos.length > 0) {
        const prod = productos[0]
        const hace7dias = new Date()
        hace7dias.setDate(hace7dias.getDate() - 7)
        const { data: movimientos } = await supabase
          .from('movimientos')
          .select('tipo, cantidad')
          .eq('producto_id', prod.id)
          .gte('fecha', hace7dias.toISOString())

        const salidas = (movimientos || []).filter(m => m.tipo === 'salida')
        const totalSalidas = salidas.reduce((s, m) => s + m.cantidad, 0)
        historial = {
          ritmo_diario: (totalSalidas / 7).toFixed(1),
          dias_restantes: totalSalidas > 0 ? Math.floor(prod.stock / (totalSalidas / 7)) : 'muchos',
          salidas_7dias: totalSalidas,
        }
      }
    } catch (e) { console.error('Error pre-fetch historial:', e) }

    // Intentar agente con tools
    let mensajeIA = ''
    try {
      const result = await generateText({
        model: v0('v0-1.5-md'),
        maxSteps: 2,
        system: `Eres InventBot. Alerta de stock crítico. Llama a obtener_contexto UNA VEZ, luego redacta la alerta.
Sé directo, urgente y breve. Usa emojis. Responde SOLO con el mensaje.`,
        prompt: `Producto "${nombre}" cayó a ${stock} unidades (mínimo: ${stock_minimo}). Vendido por: ${usuario || 'Sistema'}. Investiga y alerta.`,
        tools: {
          obtener_contexto: tool({
            description: 'Historial de consumo del producto.',
            parameters: z.object({}),
            execute: async () => historial,
          }),
        },
      })
      mensajeIA = result.text
    } catch (agentErr) {
      console.error('Agent failed:', agentErr.message)
    }

    // Fallback: simple
    if (!mensajeIA) {
      try {
        const result = await generateText({
          model: v0('v0-1.5-md'),
          prompt: `Eres InventBot. Redacta una alerta breve de stock crítico para Telegram.
Producto: ${nombre}. Stock: ${stock} (mínimo: ${stock_minimo}). Vendido por: ${usuario || 'Sistema'}.
Ritmo: ${historial.ritmo_diario || '?'} uds/día. Días restantes estimados: ${historial.dias_restantes || '?'}.
Sé urgente y directo. Usa emojis.`,
        })
        mensajeIA = result.text
      } catch (e) {
        console.error('Simple gen failed:', e.message)
      }
    }

    // Fallback estático
    if (!mensajeIA) {
      mensajeIA = `🚨 *STOCK CRÍTICO* 🚨\n📦 *${nombre}*: ${stock} uds (mín: ${stock_minimo})\n👤 Vendido por: ${usuario || 'Sistema'}\n⏳ Ritmo: ~${historial.ritmo_diario || '?'} uds/día\n_Reponer urgente._`
    }

    // Enviar a Telegram
    const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`
    const response = await fetch(telegramUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: mensajeIA, parse_mode: 'Markdown' })
    })

    const telegramResult = await response.json()
    if (!telegramResult.ok) {
      await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: mensajeIA })
      })
    }

    // Guardar en Insights
    try {
      await supabase.from('logs').insert({
        mensaje: `🚨 ALERTA STOCK | ${mensajeIA}`,
        nivel: 'ai'
      })
    } catch (logErr) {
      console.error('Error guardando log:', logErr)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error en alerta-stock:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

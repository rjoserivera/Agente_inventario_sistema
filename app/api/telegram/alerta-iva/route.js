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
    const { ivaAntiguo, ivaNuevo } = data || {}

    const botToken = process.env.TELEGRAM_BOT_TOKEN
    const chatId = process.env.TELEGRAM_CHAT_ID

    if (!botToken || !chatId || botToken === 'TU_TOKEN_AQUI') {
      return NextResponse.json(
        { success: false, error: 'Configuración de Telegram incompleta.' },
        { status: 400 }
      )
    }

    // Pre-fetch impacto en precios
    let impacto = {}
    try {
      const { data: productos } = await supabase
        .from('productos')
        .select('nombre, precio')
        .not('precio', 'is', null)
        .order('precio', { ascending: false })
        .limit(5)

      if (productos && productos.length > 0) {
        impacto = {
          ejemplos: productos.map(p => ({
            nombre: p.nombre,
            antes: Math.round(p.precio * (1 + ivaAntiguo / 100)),
            despues: Math.round(p.precio * (1 + ivaNuevo / 100)),
            dif: Math.round(p.precio * (ivaNuevo - ivaAntiguo) / 100),
          })),
          total_afectados: productos.length,
        }
      }
    } catch (e) { console.error('Error pre-fetch precios:', e) }

    // Intentar agente
    let mensajeIA = ''
    try {
      const result = await generateText({
        model: v0('v0-1.5-md'),
        maxSteps: 2,
        system: `Eres InventBot. El IVA cambió. Llama a ver_impacto UNA VEZ, luego redacta la alerta.
Indica el cambio, muestra ejemplos de precios. Responde SOLO con el mensaje.`,
        prompt: `IVA: ${ivaAntiguo}% → ${ivaNuevo}%. Consulta impacto y redacta.`,
        tools: {
          ver_impacto: tool({
            description: 'Impacto del cambio de IVA en precios.',
            parameters: z.object({}),
            execute: async () => impacto,
          }),
        },
      })
      mensajeIA = result.text
    } catch (agentErr) {
      console.error('Agent failed:', agentErr.message)
    }

    // Fallback simple
    if (!mensajeIA) {
      try {
        const ejemplosTexto = impacto.ejemplos?.map(e => `${e.nombre}: $${e.antes} → $${e.despues} (${e.dif > 0 ? '+' : ''}$${e.dif})`).join('\n') || 'Sin datos'
        const result = await generateText({
          model: v0('v0-1.5-md'),
          prompt: `Eres InventBot. Redacta alerta de cambio de IVA para Telegram.
IVA anterior: ${ivaAntiguo}%. IVA nuevo: ${ivaNuevo}%.
Ejemplos de impacto:\n${ejemplosTexto}\nSé informativo y profesional. Usa emojis.`,
        })
        mensajeIA = result.text
      } catch (e) {
        console.error('Simple gen failed:', e.message)
      }
    }

    // Fallback estático
    if (!mensajeIA) {
      mensajeIA = `🔄 *CAMBIO DE IVA*\n\nEl IVA cambió de *${ivaAntiguo}%* a *${ivaNuevo}%*.\nLos precios finales se ajustarán automáticamente en el POS.`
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
        mensaje: `🤖 CAMBIO DE IVA | ${ivaAntiguo}% → ${ivaNuevo}% | ${mensajeIA}`,
        nivel: 'ai'
      })
    } catch (logErr) {
      console.error('Error guardando log:', logErr)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error en alerta-iva:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

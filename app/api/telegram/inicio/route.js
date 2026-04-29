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
    const { usuario } = data || {}

    const botToken = process.env.TELEGRAM_BOT_TOKEN
    const chatId = process.env.TELEGRAM_CHAT_ID

    if (!botToken || !chatId || botToken === 'TU_TOKEN_AQUI') {
      return NextResponse.json(
        { success: false, error: 'Configuración de Telegram incompleta en el servidor.' },
        { status: 400 }
      )
    }

    const fecha = new Date().toLocaleString('es-CL', {
      timeZone: 'America/Santiago',
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })

    // Obtener datos del inventario para el agente
    let datosInventario = {}
    try {
      const { data: productos } = await supabase.from('productos').select('nombre, stock, stock_minimo')
      const todos = productos || []
      const criticos = todos.filter(p => p.stock <= p.stock_minimo)
      datosInventario = {
        total: todos.length,
        criticos: criticos.length,
        listaCriticos: criticos.map(p => `${p.nombre} (${p.stock}/${p.stock_minimo})`).join(', ') || 'Ninguno'
      }
    } catch (e) {
      console.error('Error consultando inventario:', e)
    }

    // Intentar generar con el agente (tools)
    let mensajeIA = ''
    try {
      const result = await generateText({
        model: v0('v0-1.5-md'),
        maxSteps: 2,
        system: `Eres InventBot, el agente de inventario inteligente.
Un nuevo turno acaba de abrirse. Llama a revisar_estado_inventario UNA VEZ, luego redacta el anuncio.
Incluye fecha, cajero y si hay alertas. Sé breve y motivador. Usa emojis. Responde SOLO con el mensaje.`,
        prompt: `Turno abierto por "${usuario || 'Cajero'}" a las ${fecha}. Revisa y anuncia.`,
        tools: {
          revisar_estado_inventario: tool({
            description: 'Estado actual del inventario.',
            parameters: z.object({}),
            execute: async () => datosInventario,
          }),
        },
      })
      mensajeIA = result.text
    } catch (agentErr) {
      console.error('Agent failed, falling back to simple generation:', agentErr.message)
    }

    // Fallback: generateText simple sin tools
    if (!mensajeIA) {
      try {
        const result = await generateText({
          model: v0('v0-1.5-md'),
          prompt: `Eres InventBot. Redacta un mensaje breve de apertura de turno para Telegram.
Cajero: ${usuario || 'Cajero'}. Fecha: ${fecha}.
Inventario: ${datosInventario.total || '?'} productos, ${datosInventario.criticos || 0} en stock crítico (${datosInventario.listaCriticos || 'ninguno'}).
Usa emojis, sé motivador. NO uses saludos largos.`,
        })
        mensajeIA = result.text
      } catch (simpleErr) {
        console.error('Simple generation also failed:', simpleErr.message)
      }
    }

    // Fallback final: mensaje estático
    if (!mensajeIA) {
      mensajeIA = `🟢 *TURNO INICIADO*\n📅 ${fecha}\n👤 Cajero: *${usuario || 'Cajero'}*\n📦 Productos: ${datosInventario.total || '?'} | Críticos: ${datosInventario.criticos || 0}\n_Sistema listo para operar._`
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
      // Reintentar sin Markdown por si tiene caracteres que rompen el parse
      await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: mensajeIA })
      })
    }

    // Guardar en Insights
    try {
      await supabase.from('logs').insert({
        mensaje: `🟢 INICIO TURNO | Cajero: ${usuario || 'N/A'} | ${mensajeIA}`,
        nivel: 'ai'
      })
    } catch (logErr) {
      console.error('Error guardando log de inicio:', logErr)
    }

    return NextResponse.json({ success: true, message: 'Reporte enviado' })
  } catch (error) {
    console.error('Error en inicio turno:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

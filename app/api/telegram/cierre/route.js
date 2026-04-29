import { NextResponse } from 'next/server'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText, tool } from 'ai'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'

const v0 = createOpenAI({
  apiKey: process.env.V0_API_TOKEN,
  baseURL: 'https://api.v0.dev/v1',
})

export async function POST(request) {
  try {
    const data = await request.json()
    const { totalNeto, totalIva, totalBruto, totalItems, transacciones, productosCriticos, usuario } = data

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

    // Pre-fetch data for the agent
    let ventasRecientes = {}
    let inventarioGeneral = {}
    try {
      const hace7dias = new Date()
      hace7dias.setDate(hace7dias.getDate() - 7)
      const { data: ventas } = await supabase
        .from('ventas')
        .select('total_bruto')
        .gte('created_at', hace7dias.toISOString())
      
      if (ventas && ventas.length > 0) {
        const totalHist = ventas.reduce((s, v) => s + (v.total_bruto || 0), 0)
        ventasRecientes = {
          hay_datos: true,
          total_ventas_7dias: ventas.length,
          ingreso_total_7dias: Math.round(totalHist),
          promedio_por_venta: Math.round(totalHist / ventas.length),
        }
      }
    } catch (e) { console.error('Error pre-fetch ventas:', e) }

    try {
      const { data: productos } = await supabase.from('productos').select('nombre, stock, stock_minimo, precio')
      const todos = productos || []
      const criticos = todos.filter(p => p.stock <= p.stock_minimo)
      inventarioGeneral = {
        total_productos: todos.length,
        total_criticos: criticos.length,
        valor_estimado: Math.round(todos.reduce((s, p) => s + ((p.precio || 0) * p.stock), 0)),
        criticos_lista: criticos.map(p => `${p.nombre} (${p.stock}/${p.stock_minimo})`).join(', ') || 'Ninguno',
      }
    } catch (e) { console.error('Error pre-fetch inventario:', e) }

    // Intentar generar con agente (tools)
    let mensajeIA = ''
    try {
      const result = await generateText({
        model: v0('v0-1.5-md'),
        maxSteps: 2,
        system: `Eres InventBot, el agente de inventario inteligente.
Cierre de turno. Llama a consultar_contexto UNA VEZ, luego redacta el reporte COMPLETO.
Integra TODOS los montos en tu narrativa. Evalúa el desempeño honestamente.
Tono: analista financiero directo. Usa emojis. Responde SOLO con el reporte.`,
        prompt: `Cierre: ${fecha}. Cajero: ${usuario || '?'}. ${transacciones} transacciones, ${totalItems} items. Bruto: $${Math.round(totalBruto)}, IVA: $${Math.round(totalIva)}, Neto: $${Math.round(totalNeto)}. Críticos: ${productosCriticos?.length > 0 ? productosCriticos.map(p => p.nombre + '(' + p.stock + ')').join(', ') : 'Ninguno'}. Consulta contexto y genera reporte.`,
        tools: {
          consultar_contexto: tool({
            description: 'Contexto del negocio: ventas recientes e inventario.',
            parameters: z.object({}),
            execute: async () => ({ ventasRecientes, inventarioGeneral }),
          }),
        },
      })
      mensajeIA = result.text
    } catch (agentErr) {
      console.error('Agent failed, falling back:', agentErr.message)
    }

    // Fallback: generateText simple
    if (!mensajeIA) {
      try {
        const result = await generateText({
          model: v0('v0-1.5-md'),
          prompt: `Eres InventBot. Redacta un reporte de cierre de turno para Telegram.
Fecha: ${fecha}. Cajero: ${usuario || '?'}.
Transacciones: ${transacciones}. Items: ${totalItems}.
Bruto: $${Math.round(totalBruto)}. IVA: $${Math.round(totalIva)}. Neto: $${Math.round(totalNeto)}.
Críticos: ${productosCriticos?.map(p => p.nombre).join(', ') || 'Ninguno'}.
Historial 7 días: ${ventasRecientes.total_ventas_7dias || '?'} ventas, $${ventasRecientes.ingreso_total_7dias || '?'}.
Inventario: ${inventarioGeneral.total_productos || '?'} productos, ${inventarioGeneral.total_criticos || 0} críticos.
Integra los montos en tu narrativa. Evalúa honestamente. Usa emojis. NO uses saludos.`,
        })
        mensajeIA = result.text
      } catch (simpleErr) {
        console.error('Simple generation also failed:', simpleErr.message)
      }
    }

    // Fallback final: mensaje estático
    if (!mensajeIA) {
      mensajeIA = `🧾 *CIERRE DE TURNO* — ${fecha}\n👤 Cajero: *${usuario || '?'}*\n\n📊 ${transacciones} transacciones | ${totalItems} items\n💰 Bruto: $${Math.round(totalBruto)} | IVA: $${Math.round(totalIva)} | Neto: $${Math.round(totalNeto)}\n\n${productosCriticos?.length > 0 ? `⚠️ Stock crítico: ${productosCriticos.map(p => p.nombre).join(', ')}` : '✅ Stock sin alertas.'}`
    }

    // Enviar a Telegram
    const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`
    const response = await fetch(telegramUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: mensajeIA, parse_mode: 'Markdown' })
    })

    const resultTelegram = await response.json()
    if (!resultTelegram.ok) {
      // Reintentar sin Markdown
      await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: mensajeIA })
      })
    }

    // Guardar en Insights
    try {
      await supabase.from('logs').insert({
        mensaje: `🤖 ANÁLISIS CIERRE | Cajero: ${usuario || 'N/A'} | $${Math.round(totalBruto)} bruto | ${transacciones} transacciones | ${mensajeIA}`,
        nivel: 'ai'
      })
    } catch (logErr) {
      console.error('Error guardando log de cierre:', logErr)
    }

    return NextResponse.json({ success: true, message: 'Reporte enviado a Telegram' })
  } catch (error) {
    console.error('Error al enviar telegram:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

// /api/alerts/[id]/events — record alert trigger event + dispatch notifications
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

async function getSetting(key: string): Promise<string> {
  const row = await db.appSetting.findUnique({ where: { key } }).catch(() => null)
  return row?.value ?? ''
}

async function sendTelegram(token: string, chatId: string, text: string): Promise<boolean> {
  if (!token || !chatId) return false
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
      signal: controller.signal,
    })
    clearTimeout(timer)
    return res.ok
  } catch {
    return false
  }
}

async function sendWebhook(url: string, payload: Record<string, unknown>): Promise<boolean> {
  if (!url) return false
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    clearTimeout(timer)
    return res.ok
  } catch {
    return false
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body || typeof body.price !== 'number') {
    return NextResponse.json({ error: 'price is required' }, { status: 400 })
  }
  const message = body.message || 'Alert triggered'
  const event = await db.alertEvent.create({
    data: {
      alertId: id,
      price: body.price,
      message,
    },
  })
  await db.alert
    .update({
      where: { id },
      data: {
        triggeredCount: { increment: 1 },
        lastTriggeredAt: new Date(),
        status: 'triggered',
      },
    })
    .catch(() => null)

  // ---- dispatch external notifications ----
  let delivered: string | null = null
  const alert = await db.alert.findUnique({ where: { id } }).catch(() => null)
  if (alert) {
    const text = `🔔 <b>PineTrader Alert</b>\n${alert.symbol} (${alert.interval})\n${message}\nPrice: ${body.price}`
    if (alert.notifyTelegram) {
      const token = await getSetting('telegramBotToken')
      const chatId = await getSetting('telegramChatId')
      const ok = await sendTelegram(token, chatId, text)
      if (ok) delivered = 'telegram'
    }
    if (alert.notifyWebhook) {
      const url = await getSetting('webhookUrl')
      const ok = await sendWebhook(url, {
        source: 'pinetrader',
        alertId: id,
        symbol: alert.symbol,
        interval: alert.interval,
        kind: alert.kind,
        message,
        price: body.price,
        time: new Date().toISOString(),
      })
      delivered = delivered === 'telegram' ? 'both' : 'webhook'
    }
    if (delivered) {
      await db.alertEvent.update({ where: { id: event.id }, data: { delivered } }).catch(() => null)
    }
  }

  return NextResponse.json({ data: { ...event, delivered } }, { status: 201 })
}

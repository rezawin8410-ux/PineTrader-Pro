// /api/settings/test-notify — send a test message through Telegram / webhook
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const channel: 'telegram' | 'webhook' = body?.channel === 'webhook' ? 'webhook' : 'telegram'
  const results: Record<string, boolean | string> = {}

  if (channel === 'telegram') {
    // body may carry fresh credentials, otherwise use the stored ones
    let token: string = typeof body?.telegramBotToken === 'string' ? body.telegramBotToken : ''
    let chatId: string = typeof body?.telegramChatId === 'string' ? body.telegramChatId : ''
    if (token.includes('••••')) token = ''
    if (!token || !chatId) {
      const rows = await db.appSetting.findMany()
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]))
      token = token || map['telegramBotToken'] || ''
      chatId = chatId || map['telegramChatId'] || ''
    }
    if (!token || !chatId) {
      return NextResponse.json({ error: 'telegram_not_configured' }, { status: 400 })
    }
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: '🚀 <b>PineTrader Pro</b>\nTelegram connection is working. Alerts will arrive here.',
          parse_mode: 'HTML',
        }),
        signal: controller.signal,
      })
      clearTimeout(timer)
      results.telegram = res.ok
      if (!res.ok) results.telegramDetail = `HTTP ${res.status}`
    } catch (e) {
      results.telegram = false
      results.telegramDetail = (e as Error).message.slice(0, 80)
    }
  } else {
    let url: string = typeof body?.webhookUrl === 'string' ? body.webhookUrl : ''
    if (!url) {
      const row = await db.appSetting.findUnique({ where: { key: 'webhookUrl' } }).catch(() => null)
      url = row?.value ?? ''
    }
    if (!url || !/^https?:\/\//.test(url)) {
      return NextResponse.json({ error: 'webhook_not_configured' }, { status: 400 })
    }
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          source: 'pinetrader',
          test: true,
          message: 'PineTrader Pro webhook test',
          time: new Date().toISOString(),
        }),
        signal: controller.signal,
      })
      clearTimeout(timer)
      results.webhook = res.ok
      if (!res.ok) results.webhookDetail = `HTTP ${res.status}`
    } catch (e) {
      results.webhook = false
      results.webhookDetail = (e as Error).message.slice(0, 80)
    }
  }

  return NextResponse.json({ data: results })
}

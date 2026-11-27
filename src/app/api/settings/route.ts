// /api/settings — global app settings (key/value store)
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const ALLOWED_KEYS = [
  'telegramBotToken',
  'telegramChatId',
  'webhookUrl',
  'screenerInterval',
  'screenerScript',
]

export async function GET() {
  const rows = await db.appSetting.findMany()
  const out: Record<string, string> = {}
  for (const r of rows) {
    // never leak the raw bot token to the client — mask it
    if (r.key === 'telegramBotToken' && r.value) {
      out[r.key] = r.value.slice(0, 6) + '••••' + (r.value.length > 10 ? r.value.slice(-4) : '')
    } else {
      out[r.key] = r.value
    }
  }
  return NextResponse.json({ data: out })
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid body' }, { status: 400 })
  }
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (!ALLOWED_KEYS.includes(key)) continue
    if (typeof value !== 'string') continue
    // mask-only tokens (unchanged from GET) are skipped so they aren't overwritten
    if (key === 'telegramBotToken' && value.includes('••••')) continue
    await db.appSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    })
  }
  return NextResponse.json({ ok: true })
}

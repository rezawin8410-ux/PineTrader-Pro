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
  // custom AI provider (OpenAI-compatible endpoint)
  'aiBaseUrl',
  'aiApiKey',
  'aiModel',
]

// secret keys are masked in GET and skipped on PUT when the client echoes the mask back
const SECRET_KEYS = ['telegramBotToken', 'aiApiKey']

function maskSecret(v: string): string {
  return v.slice(0, 6) + '••••' + (v.length > 10 ? v.slice(-4) : '')
}

export async function GET() {
  const rows = await db.appSetting.findMany()
  const out: Record<string, string> = {}
  for (const r of rows) {
    // never leak raw secrets to the client — mask them
    if (SECRET_KEYS.includes(r.key) && r.value) {
      out[r.key] = maskSecret(r.value)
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
    // mask-only secrets (unchanged from GET) are skipped so they aren't overwritten
    if (SECRET_KEYS.includes(key) && value.includes('••••')) continue
    await db.appSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    })
  }
  return NextResponse.json({ ok: true })
}

// POST /api/settings/test-ai — verify a custom OpenAI-compatible AI provider.
// Accepts explicit {baseUrl, apiKey, model} (from the settings form) or {} to test
// the currently saved provider. Never stores anything; never echoes the key.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  let baseUrl = String(body.baseUrl ?? '').trim().replace(/\/+$/, '')
  const apiKey = String(body.apiKey ?? '').trim()
  const model = String(body.model ?? '').trim()

  // no explicit values → test the saved ones
  if (!baseUrl || !apiKey || !model) {
    try {
      const rows = await db.appSetting.findMany({
        where: { key: { in: ['aiBaseUrl', 'aiApiKey', 'aiModel'] } },
      })
      const map: Record<string, string> = {}
      for (const r of rows) map[r.key] = r.value.trim()
      baseUrl = (baseUrl || map.aiBaseUrl || '').replace(/\/+$/, '')
      const savedKey = map.aiApiKey || ''
      const effKey = apiKey || (savedKey.includes('••••') ? '' : savedKey)
      if (!baseUrl || !effKey || !(model || map.aiModel)) {
        return NextResponse.json({
          ok: false,
          error: 'missing-fields',
          detail: 'Base URL, API key and model are all required',
        })
      }
      return await probe(baseUrl, effKey, model || map.aiModel)
    } catch {
      return NextResponse.json({ ok: false, error: 'db-error', detail: 'Could not read saved settings' })
    }
  }
  return await probe(baseUrl, apiKey, model)
}

async function probe(baseUrl: string, apiKey: string, model: string) {
  if (!/^https?:\/\//.test(baseUrl)) {
    return NextResponse.json({ ok: false, error: 'bad-url', detail: 'Base URL must start with http(s)://' })
  }
  const started = Date.now()
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
        max_tokens: 10,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(30_000),
    })
    const ms = Date.now() - started
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      let detail = text.slice(0, 220)
      try {
        const j = JSON.parse(text)
        detail = j?.error?.message || j?.message || detail
      } catch {}
      return NextResponse.json({ ok: false, error: `http-${res.status}`, detail: detail || res.statusText })
    }
    const j = await res.json()
    const content = j?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) {
      return NextResponse.json({ ok: false, error: 'empty', detail: 'Endpoint responded but returned no completion' })
    }
    return NextResponse.json({ ok: true, data: { model, latencyMs: ms, reply: content.trim().slice(0, 40) } })
  } catch (e) {
    const detail = e instanceof Error ? e.message : 'connection failed'
    return NextResponse.json({ ok: false, error: 'network', detail })
  }
}

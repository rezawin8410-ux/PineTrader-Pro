// AI assistant endpoint — Pine script generation, error fixing, code explanation,
// code review/optimization, strategy idea brainstorming, strategy coaching,
// market-scan interpretation and free chat.
// Uses the custom OpenAI-compatible provider saved in settings when configured,
// otherwise falls back to the built-in z-ai-web-dev-sdk (server side only).
// Prompt building + Pine validation live in src/lib/ai-prompts.ts (shared with
// the static GitHub-Pages shim so both paths behave identically).
import { NextRequest, NextResponse } from 'next/server'
import ZAI from 'z-ai-web-dev-sdk'
import {
  buildMessages,
  selfHeal,
  type AiMode,
} from '@/lib/ai-prompts'

export const maxDuration = 300

// ---- custom provider (any OpenAI-compatible /chat/completions endpoint) ----
async function getCustomProvider(): Promise<{ baseUrl: string; apiKey: string; model: string } | null> {
  try {
    const { db } = await import('@/lib/db')
    const rows = await db.appSetting.findMany({ where: { key: { in: ['aiBaseUrl', 'aiApiKey', 'aiModel'] } } })
    const map: Record<string, string> = {}
    for (const r of rows) map[r.key] = r.value.trim()
    const { aiBaseUrl: baseUrl, aiApiKey: apiKey, aiModel: model } = map
    if (baseUrl && apiKey && model && /^https?:\/\//.test(baseUrl)) {
      return { baseUrl: baseUrl.replace(/\/+$/, ''), apiKey, model }
    }
    return null
  } catch {
    return null
  }
}

async function callCustom(
  provider: { baseUrl: string; apiKey: string; model: string },
  messages: { role: string; content: string }[],
  maxTokens?: number
): Promise<string> {
  const res = await fetch(`${provider.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${provider.apiKey}`,
    },
    body: JSON.stringify({
      model: provider.model,
      messages,
      max_tokens: maxTokens ?? 4096,
      temperature: 0.7,
    }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    let detail = text.slice(0, 300)
    try {
      const j = JSON.parse(text)
      detail = j?.error?.message || j?.message || detail
    } catch {}
    throw new Error(`provider ${res.status}: ${detail || 'request failed'}`)
  }
  const j = await res.json()
  const content = j?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) throw new Error('empty AI response')
  return content
}

async function callLLM(messages: { role: string; content: string }[]): Promise<string> {
  const custom = await getCustomProvider()
  let lastErr: unknown = null
  if (custom) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await callCustom(custom, messages)
      } catch (e) {
        lastErr = e
      }
      if (attempt < 2) await new Promise((r) => setTimeout(r, 800))
    }
    throw lastErr instanceof Error ? lastErr : new Error('AI request failed')
  }
  const zai = await ZAI.create()
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const completion = await zai.chat.completions.create({
        messages: messages as { role: 'user' | 'assistant'; content: string }[],
        thinking: { type: 'disabled' },
      })
      const content = completion.choices[0]?.message?.content ?? ''
      if (content.trim()) return content
      lastErr = new Error('empty AI response')
    } catch (e) {
      lastErr = e
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, 800))
  }
  throw lastErr instanceof Error ? lastErr : new Error('AI request failed')
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const mode = (body.mode || 'chat') as AiMode
    const messages = buildMessages(mode, body)
    const content = await callLLM(messages)
    const finalContent = await selfHeal(callLLM, mode, messages, content)
    return NextResponse.json({ ok: true, data: { content: finalContent, mode } })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'AI request failed'
    return NextResponse.json({ ok: false, error: msg }, { status: 500 })
  }
}

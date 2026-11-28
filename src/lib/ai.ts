// Client-side helpers for the AI assistant (fetch + response parsing)
'use client'

export interface AiMsg {
  role: 'user' | 'assistant'
  content: string
}

export type AiMode = 'generate' | 'fix' | 'explain' | 'coach' | 'scan' | 'chat' | 'review' | 'ideas' | 'optcoach'

export async function askAI(
  mode: AiMode,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; content?: string; error?: string }> {
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode, ...payload }),
    })
    const j = await res.json()
    if (j.ok && j.data?.content) return { ok: true, content: j.data.content }
    return { ok: false, error: j.error || 'AI request failed' }
  } catch {
    return { ok: false, error: 'network error' }
  }
}

export type AiSegment =
  | { kind: 'text'; text: string }
  | { kind: 'code'; lang: string; code: string }

// Split an assistant reply into prose text segments and fenced code blocks.
export function splitAiSegments(text: string): AiSegment[] {
  const segs: AiSegment[] = []
  const re = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g
  let last = 0
  let m: RegExpExecArray | null
  let sawPine = false
  while ((m = re.exec(text))) {
    const before = text.slice(last, m.index).trim()
    if (before) segs.push({ kind: 'text', text: before })
    const lang = (m[1] || '').toLowerCase()
    const code = m[2] ?? ''
    if (lang === 'pine' || lang === 'pinescript' || lang === 'pinejs') {
      sawPine = true
      segs.push({ kind: 'code', lang: 'pine', code: code.trim() })
    } else {
      segs.push({ kind: 'code', lang: lang || 'text', code: code.trim() })
    }
    last = m.index + m[0].length
  }
  const tail = text.slice(last).trim()
  if (tail) segs.push({ kind: 'text', text: tail })
  // normalise: if a plain ``` block holds a //@version=5 script, treat it as pine
  if (!sawPine) {
    for (const s of segs) {
      if (s.kind === 'code' && (s.lang === 'text' || s.lang === '') && s.code.includes('//@version=5')) {
        s.lang = 'pine'
      }
    }
  }
  return segs
}

// extract the first pine script from an AI reply (or null)
export function extractPine(text: string): string | null {
  const segs = splitAiSegments(text)
  const pine = segs.find((s) => s.kind === 'code' && s.lang === 'pine')
  return pine && pine.kind === 'code' ? pine.code : null
}

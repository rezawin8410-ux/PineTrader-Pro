// AI assistant endpoint — Pine script generation, error fixing, code explanation,
// code review/optimization, strategy idea brainstorming, strategy coaching,
// market-scan interpretation and free chat.
// Uses the custom OpenAI-compatible provider saved in settings when configured,
// otherwise falls back to the built-in z-ai-web-dev-sdk (server side only).
import { NextRequest, NextResponse } from 'next/server'
import ZAI from 'z-ai-web-dev-sdk'
import { db } from '@/lib/db'
import { runPineScript } from '@/lib/pine/engine'
import type { Bar } from '@/lib/pine/types'

export const maxDuration = 300

// ---- custom provider (any OpenAI-compatible /chat/completions endpoint) ----
async function getCustomProvider(): Promise<{ baseUrl: string; apiKey: string; model: string } | null> {
  try {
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
      messages: messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user',
        content: m.content,
      })),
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

type AiMode = 'generate' | 'fix' | 'explain' | 'coach' | 'scan' | 'chat' | 'review' | 'ideas' | 'optcoach'

interface ChatMsg {
  role: 'user' | 'assistant'
  content: string
}

// The Pine dialect actually supported by this app's interpreter.
const DIALECT = `PINE SCRIPT DIALECT SUPPORTED BY THIS APP (a subset interpreter of TradingView Pine v5, running on Binance OHLCV candles):
- Header: first line must be //@version=5 then indicator("Title", "Short", overlay=true|false) or strategy("Title", "Short", overlay=..., initial_capital=10000, commission_value=0.05)
- Built-in series: open high low close volume hl2 hlc3 ohlc4
- ta.* functions: sma(src,len) ema(src,len) rma(src,len) wma(src,len) hma(src,len) vwma(src,len) rsi(src,len) macd(src,fast,slow,sig) returns tuple [macdLine, signalLine, hist] | stoch(close,high,low,len) returns tuple [%k,%d] | atr(len) tr stdev(src,len) deviation bb(src,len,mult) returns tuple [middle,upper,lower] | bbw supertrend(factor,atrLen) returns tuple [supertrend, direction] | crossover(a,b) crossunder(a,b) cross(a,b) highest(src,len) lowest(src,len) change(src) mom(src,len) cum(src) vwap barssince(cond) valuewhen(cond,src,occurrence) rising(src,len) falling(src,len) linreg(src,len,offset) obv fixnan(src) cci(src,len) mfi(src,len) wpr(len) roc(src,len) sar(start,inc,max) pivothigh(src,left,right) pivotlow(src,left,right)
- math.*: abs max min pow sqrt round floor ceil log exp sign avg
- str.*: tostring(v, format) tonumber length contains
- color.*: new(color, transp) rgb(r,g,b) from_gradient(v,bottom_v,top_v,bottom_color,top_color); constants: aqua black blue fuchsia gray green lime maroon navy olive orange purple red silver teal white yellow
- input.*: int(defval,title,minval,maxval,step) float(...) bool(defval,title) string(defval,title,options=[...]) color(defval,title) source(defval,title) — all tunable in the app's params panel
- Top-level outputs: plot(series,title,color,linewidth,style) plotshape(cond,title,style,location,color) hline(price,title,color,linestyle) bgcolor(color) barcolor(color) fill(plot1,plot2,color) alertcondition(cond,title,message) alert(message)
- plot styles: plot.style_line plot.style_histogram plot.style_columns plot.style_circles plot.style_area plot.style_stepline plot.style_linebr
- plotshape styles: shape.triangleup shape.triangledown shape.xcross shape.circle shape.flag shape.labelup shape.labeldown; location.abovebar location.belowbar
- Strategy calls: strategy.entry(id, strategy.long|strategy.short) strategy.close(id) strategy.exit(id, from_entry="id", stop=price, limit=price, loss=ticks, profit=ticks)
- strategy namespace reads: strategy.equity strategy.position_avg_price strategy.position_size strategy.netprofit strategy.opentrades strategy.closedtrades
- Statements: x = expr | var x = expr (persistent) | x := expr (reassign) | [a,b] = tupleExpr | if/else if/else with indented blocks | for i = 0 to 10 (indented body) | user-defined functions: name(a, b) => ... indented body, last expression returned
- Always namespace every call: ta.sma(...), ta.barssince(...), math.abs(...), str.tostring(...), color.new(...), input.int(...) — bare names like sma() or barssince() do NOT exist
- Series history: any series var supports [n] e.g. close[1], myEma[2]
- Ternary cond ? a : b, na, nz(x, replacement), true/false
NOT supported — never use: request.security, request.data, arrays, maps, matrices, "type" declarations, switch, while loops, varip, label/line/table/box drawing objects, import, arrays.*

STYLE RULES for generated scripts:
- Under ~120 lines, clean, every tunable parameter exposed via input.*
- strategy scripts must actually trade: strategy.entry + strategy.exit/close logic based on real conditions
- plot meaningful outputs so the user sees something on the chart
- Code comments in English (LTR-safe); the surrounding prose answer in the user's language`

const BASE_RULES = `You are "PineTrader Pro Assistant", an expert Pine Script v5 developer and trading-education coach living inside a web app (PineTrader Pro) that RUNS Pine scripts in its own subset interpreter on Binance candle data (spot symbols like BTCUSDT, intervals 15m/1h/4h/1d).
${DIALECT}
Formatting rules for your answer:
- Any Pine code you return must be ONE complete script inside a fenced code block that starts with \`\`\`pine
- Keep prose concise, use short bullets, no giant headings
- Never invent functions that are not in the supported dialect; if the user asks for something impossible in this dialect, say so briefly and offer the closest supported alternative
- Reply in {LANG}`

const FA = 'Persian (Farsi) — natural, friendly, technical terms can stay in English'
const EN = 'English'

function buildUserPrompt(mode: AiMode, p: Record<string, unknown>): string {
  const ctx = `Chart context: symbol=${p.symbol || 'BTCUSDT'}, interval=${p.interval || '1h'}.`
  switch (mode) {
    case 'generate':
      return `Create a COMPLETE, runnable Pine v5 script for this request:
"""${String(p.prompt || '')}"""
${ctx}
Return: 1) one \`\`\`pine block with the full script (it must compile in the subset dialect), 2) a short explanation (what it does, how to tune it) in a few bullets.`
    case 'fix': {
      const err = p.error as { message?: string; line?: number } | undefined
      return `This script failed to compile/run in the app's subset interpreter.
ERROR: ${err?.message || 'unknown error'} (line ${err?.line ?? '?'})
SCRIPT:
${String(p.code || '')}
${ctx}
Return: 1) one \`\`\`pine block with the FULL corrected script (same behaviour, working), 2) a bullet list explaining exactly what you changed, briefly, in the user's language.`
    }
    case 'explain':
      return `Explain this Pine script to the user, briefly and clearly, line-group by line-group (not every trivial line). Mention what inputs/params exist and what gets plotted. No full-code block needed; you may quote short fragments inline.
SCRIPT:
${String(p.code || '')}`
    case 'review':
      return `Review and OPTIMIZE this Pine script that runs in the app's subset interpreter. Act as a strict senior Pine developer doing a code review.
SCRIPT:
${String(p.code || '')}
${ctx}
Return, in this exact order:
1) a 1-2 line verdict (what the script does + overall quality)
2) "**Issues**" — prioritised bullet list: correctness bugs, repainting/lookahead traps, missing edge cases (na handling, division by zero), performance waste, dialect compatibility risks, missing risk management. Each bullet: the problem, why it matters, and the fix. If the script is already good, say so honestly instead of inventing problems.
3) one \`\`\`pine block with the FULL improved script — same behaviour unless the change is a clear improvement; every ta./math./str./color./input. call must keep its namespace prefix; must compile in the subset dialect
4) "**What changed**" — short bullets of the concrete diffs you made.`
    case 'ideas':
      return `Brainstorm ${'`'}3${'`'} DISTINCT, CONCRETE, tradeable strategy ideas for ${p.symbol || 'BTCUSDT'} on the ${p.interval || '1h'} timeframe (Binance spot crypto). The ideas must use genuinely different edge families — e.g. (a) trend-following/pullback, (b) mean-reversion from extremes, (c) volatility-breakout or volume/momentum — not three RSI/EMA clones.
For EACH idea output exactly:
- "**Idea N — <short name>**" heading
- 2-3 bullets: the edge/logic, entry rule, exit/risk rule (stop via ta.atr or percent, plus take-profit or trailing)
- one COMPLETE \`\`\`pine strategy script implementing it (must call strategy.entry and strategy.exit/close, every parameter exposed via input.*, under ~90 lines, must compile in the subset dialect on the first try)
${ctx}
Keep prose tight; the three scripts are the deliverable.`
    case 'coach': {
      const s = p.stats as Record<string, unknown> | undefined
      return `You are a quant coach. Analyse this strategy backtest (Binance ${p.symbol}, ${p.interval}, commission ${(Number(p.commissionPct) || 0).toFixed(2)}%, slippage ${(Number(p.slippagePct) || 0).toFixed(2)}%, position mode ${String(p.positionMode)}, position value ${String(p.positionValue)}):
${JSON.stringify(s, null, 2)}
STRATEGY CODE:
${String(p.code || '').slice(0, 4000)}
Give: 1) 2-3 sentence diagnosis of the stats (referencing the actual numbers), 2) 4-6 prioritised, CONCRETE improvement suggestions (e.g. add regime filter with ta.ema(close,200), widen stop via ta.atr, avoid overtrading with barssince, etc.) each 1-2 lines. Do not return a full script unless asked.`
    }
    case 'scan': {
      const rows = Array.isArray(p.rows) ? (p.rows as Record<string, unknown>[]).slice(0, 20) : []
      return `You are a market analyst. This is the output of a script-scanner run across Binance USDT-pairs (each row: symbol, script value/score, 24h change %, quote volume). Interpret it:
${JSON.stringify(rows, null, 2)}
Give: 1) overall market read (risk-on/off flavour, breadth), 2) notable clusters/picks with reasons tied to the numbers, 3) one caveat about scanning noise. Keep it compact, in the user's language.`
    }
    case 'optcoach': {
      const rows = Array.isArray(p.rows) ? (p.rows as Record<string, unknown>[]).slice(0, 30) : []
      const sel = p.selected as Record<string, unknown> | undefined
      return `You are a quant optimizer coach. A grid-search parameter optimization ran for this strategy (Binance ${p.symbol}, ${p.interval}, commission ${(Number(p.commissionPct) || 0).toFixed(2)}%).
RANKING METRIC: ${String(p.rankBy)}.
TOP COMBOS (best first):
${JSON.stringify(rows, null, 1)}
${sel ? `CURRENTLY PREVIEWED COMBO:
${JSON.stringify(sel, null, 1)}
` : ''}
Analyse:
1) Is the metric stable across neighbouring combos (robust) or spiky (overfit curve)? Reference actual numbers.
2) Which parameter ranges cluster as the sweet spot — name them (e.g. fastLen 8-12).
3) 1-2 concrete warnings: overfitting risk, too few trades, huge drawdown, etc.
4) One final recommendation: which combo to apply and why.
Keep it compact, in the user's language. No full script.`
    }
    case 'chat':
    default: {
      const hist = Array.isArray(p.history) ? (p.history as ChatMsg[]) : []
      const last = hist.length ? hist[hist.length - 1].content : String(p.prompt || '')
      return `User message: ${last}`
    }
  }
}

// ---- self-healing: validate generated scripts against the real engine ----
const TEST_BARS: Bar[] = (() => {
  const bars: Bar[] = []
  let p = 100
  for (let i = 0; i < 500; i++) {
    const o = p
    p = Math.max(5, p + Math.sin(i / 22) * 1.6 + Math.sin(i / 7) * 0.5)
    const c = p
    bars.push({
      time: 1700000000 + i * 3600,
      open: o,
      high: Math.max(o, c) + 0.4,
      low: Math.min(o, c) - 0.4,
      close: c,
      volume: 1000 + Math.abs(Math.sin(i / 5)) * 800,
    })
  }
  return bars
})()

function extractPineCode(text: string): string | null {
  const re = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g
  let m: RegExpExecArray | null
  let fallback: string | null = null
  while ((m = re.exec(text))) {
    const lang = (m[1] || '').toLowerCase()
    const code = (m[2] ?? '').trim()
    if (lang === 'pine' || lang === 'pinescript') return code
    if (code.includes('//@version=5')) fallback = code
  }
  return fallback
}

// every pine block in a reply (idea generator returns several scripts)
function extractAllPineCodes(text: string): string[] {
  const re = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g
  const out: string[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const lang = (m[1] || '').toLowerCase()
    const code = (m[2] ?? '').trim()
    if (lang === 'pine' || lang === 'pinescript' || code.includes('//@version=5')) out.push(code)
  }
  return out
}

function validatePine(code: string): { message: string; line: number } | null {
  try {
    const res = runPineScript(code, TEST_BARS, { symbol: 'BTCUSDT', timeFrame: '1h' })
    if (res.ok) return null
    return res.error ?? { message: 'compile failed', line: 0 }
  } catch (e) {
    return { message: e instanceof Error ? e.message : 'compile failed', line: 0 }
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const mode = (body.mode || 'chat') as AiMode
    const lang: 'fa' | 'en' = body.lang === 'en' ? 'en' : 'fa'
    const system = `You are "PineTrader Pro Assistant", an expert Pine Script v5 developer and trading-education coach living inside a web app (PineTrader Pro) that RUNS Pine scripts in its own subset interpreter on Binance candle data (spot symbols like BTCUSDT, intervals 15m/1h/4h/1d).
${DIALECT}
Formatting rules for your answer:
- Any Pine code you return must be ONE complete script inside a fenced code block that starts with \`\`\`pine
- Keep prose concise, use short bullets, no giant headings
- Never invent functions that are not in the supported dialect; if the user asks for something impossible in this dialect, say so briefly and offer the closest supported alternative
- Reply in ${lang === 'fa' ? FA : EN}`

    const user = buildUserPrompt(mode, body)

    const messages: { role: string; content: string }[] = [{ role: 'assistant', content: system }]
    // limited rolling history (multi-turn chat / follow-ups)
    const hist = Array.isArray(body.history) ? (body.history as ChatMsg[]) : []
    for (const m of hist.slice(-10)) {
      if (m.role === 'user' || m.role === 'assistant') {
        messages.push({ role: m.role, content: String(m.content).slice(0, 6000) })
      }
    }
    messages.push({ role: 'user', content: user })

    const content = await callLLM(messages)

    // self-healing loop: compile-check produced scripts, auto-repair once if broken
    let finalContent = content
    if (mode === 'generate' || mode === 'fix' || mode === 'review') {
      const pine = extractPineCode(content)
      if (pine) {
        const err = validatePine(pine)
        if (err) {
          const repairPrompt = `The script you produced failed to compile in the app's subset interpreter.
COMPILE ERROR: ${err.message} (line ${err.line})
YOUR SCRIPT:
${pine}
Return: 1) one \`\`\`pine block with the FULL corrected script (same behaviour), 2) a short bullet list of what you changed. Re-check: every ta./math./str./color./input. call needs its namespace prefix; no request.security, no arrays, no switch/while/varip/labels.`
          try {
            const repaired = await callLLM([
              ...messages,
              { role: 'assistant', content: finalContent.slice(0, 4000) },
              { role: 'user', content: repairPrompt },
            ])
            const pine2 = extractPineCode(repaired)
            if (pine2 && validatePine(pine2) === null) finalContent = repaired
          } catch {
            // keep original content — client offers manual "Fix with AI"
          }
        }
      }
    } else if (mode === 'ideas') {
      // multi-script healing: validate every ```pine block, one repair round for the failures
      const bad = extractAllPineCodes(content).filter((b) => validatePine(b) !== null)
      if (bad.length > 0) {
        const details = bad
          .map((b) => {
            const e = validatePine(b)
            return `---\nERROR: ${e?.message} (line ${e?.line})\n${b}`
          })
          .join('\n')
        try {
          const repaired = await callLLM([
            ...messages,
            { role: 'assistant', content: finalContent.slice(0, 6000) },
            {
              role: 'user',
              content: `${bad.length} of the scripts you returned failed to compile in the app's subset interpreter.
${details}
Return the FULL corrected versions of ONLY those scripts, each still in its own \`\`\`pine block, same order. Re-check: every ta./math./str./color./input. call needs its namespace prefix; no request.security, no arrays, no switch/while/varip/labels.`,
            },
          ])
          const rbBad = extractAllPineCodes(repaired).filter((b) => validatePine(b) !== null)
          if (rbBad.length < bad.length) finalContent = repaired
        } catch {
          // keep original — each code card still offers "Fix with AI" on failure
        }
      }
    }

    return NextResponse.json({ ok: true, data: { content: finalContent, mode } })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'AI request failed'
    return NextResponse.json({ ok: false, error: msg }, { status: 500 })
  }
}

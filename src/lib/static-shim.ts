// Static-hosting shim (GitHub Pages build) — intercepts /api/* fetches and serves
// them entirely client-side so the whole app works without a server:
//   • Binance market data  → called directly from the browser (data-api.binance.vision)
//   • scripts/watchlist/alerts/drawings/settings → localStorage
//   • AI assistant → the user's own OpenAI-compatible provider, called straight
//     from the browser with the same prompt/validation logic as the server route
//   • Telegram/webhook notifications → sent from the browser (CORS-friendly)
// In the normal (server) build this module is a no-op.
'use client'

import {
  buildMessages,
  selfHeal,
  type AiMode,
} from '@/lib/ai-prompts'

const IS_STATIC = process.env.NEXT_PUBLIC_STATIC === '1'

// ---- tiny localStorage helpers ----
function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function lsSet(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}
const uid = () => `st-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

type Json = Record<string, unknown>
const res = (body: Json, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// ---- realistic demo candles (offline fallback, mirrors the server generator) ----
// Random-walk with realistic base prices so fallback candles look like a real market.
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 14), 1 | t)) >>> 0
    return t / 4294967296
  }
}

const DEMO_BASE_PRICES: Record<string, number> = {
  BTCUSDT: 67000,
  ETHUSDT: 3400,
  BNBUSDT: 590,
  SOLUSDT: 155,
  XRPUSDT: 0.62,
  DOGEUSDT: 0.14,
  ADAUSDT: 0.44,
  AVAXUSDT: 32,
  LINKUSDT: 16,
  DOTUSDT: 6.5,
}

const DEMO_IV_MS: Record<string, number> = {
  '1m': 60e3, '3m': 180e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3,
  '1h': 3600e3, '2h': 7200e3, '4h': 14400e3, '1d': 86400e3, '1w': 604800e3,
}

function demoKlines(symbol: string, interval: string, limit: number): (string | number)[][] {
  const symSeed = symbol.split('').reduce((a, c) => a + c.charCodeAt(0), 1234)
  const base = DEMO_BASE_PRICES[symbol] ?? 100 + (symSeed % 90)
  const step = DEMO_IV_MS[interval] || 3600e3
  const now = Date.now()
  const lastIdx = Math.floor(now / step)
  const firstIdx = lastIdx - (limit - 1)
  // tick noise for the forming bar so the demo chart feels alive between polls
  const tick = Math.floor(now / 5000)

  // deterministic hash noise in [0,1)
  const hash = (n: number) => {
    const x = Math.sin(n * 12.9898 + symSeed * 0.0001) * 43758.5453
    return x - Math.floor(x)
  }
  // price is a PURE function of the absolute bar index → any window/poll of the
  // series stays consistent (no last-candle jumps when polling with a small limit)
  const priceAt = (i: number) =>
    base *
    (1 +
      0.1 * Math.sin(i / 41 + (symSeed % 7)) +
      0.045 * Math.sin(i / 13.7 + 2.1) +
      0.018 * Math.sin(i / 5.3 + 4.7) +
      0.006 * (hash(i) - 0.5) * 2 +
      0.0025 * (hash(i * 3 + 11) - 0.5) * 2)

  const out: (string | number)[][] = []
  for (let i = firstIdx; i <= lastIdx; i++) {
    const close = priceAt(i)
    const open = priceAt(i - 1)
    const wick = base * 0.004
    const high = Math.max(open, close) + wick * (0.3 + hash(i * 7 + 5))
    const low = Math.min(open, close) - wick * (0.3 + hash(i * 9 + 17))
    let vol = (800 + hash(i * 5 + 23) * 2200) * (base < 1 ? 1000 : 1)
    const time = i * step
    if (i === lastIdx) {
      const jr = hash(lastIdx * 101 + tick)
      vol = vol * (1 + (jr - 0.5) * 0.2)
    }
    out.push([
      time,
      open.toFixed(8),
      high.toFixed(8),
      low.toFixed(8),
      close.toFixed(8),
      vol.toFixed(8),
      time + step - 1,
      (vol * close).toFixed(8),
      300 + Math.floor(hash(i * 13 + 29) * 200),
      (vol / 2).toFixed(8),
      ((vol * close) / 2).toFixed(8),
      '0',
    ])
  }
  return out
}

function demoTicker(symbol: string) {
  const rand = mulberry32(symbol.split('').reduce((a, c) => a + c.charCodeAt(0) * 7, 99))
  const base = DEMO_BASE_PRICES[symbol] ?? 100
  const price = base * (0.98 + rand() * 0.04)
  const changePct = (rand() - 0.5) * 8
  return {
    symbol,
    lastPrice: price.toFixed(8),
    priceChangePercent: changePct.toFixed(2),
    highPrice: (price * 1.04).toFixed(8),
    lowPrice: (price * 0.96).toFixed(8),
    quoteVolume: (price * 100000 * (1 + rand())).toFixed(2),
  }
}

// session-cached direct Binance fetch (multi-host + hard timeout so censored or
// hanging networks fall back to demo data quickly instead of spinning forever)
const memCache = new Map<string, { data: unknown; ts: number }>()
const BINANCE_HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com']

async function binanceDirect<T>(path: string, ttlMs: number): Promise<T | null> {
  const hit = memCache.get(path)
  if (hit && Date.now() - hit.ts < ttlMs) return hit.data as T
  for (const host of BINANCE_HOSTS) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 4500)
      const r = await fetch(host + path, { cache: 'no-store', signal: controller.signal })
      clearTimeout(timer)
      if (!r.ok) continue
      const j = (await r.json()) as T
      memCache.set(path, { data: j, ts: Date.now() })
      return j
    } catch {
      continue
    }
  }
  return null
}

interface TickerRow { symbol: string; lastPrice: string; priceChangePercent: string; highPrice: string; lowPrice: string; quoteVolume: string }

const ALWAYS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT']

async function handleBinance(path: string, search: URLSearchParams): Promise<Response> {
  if (path === '/api/binance/klines') {
    const symbol = (search.get('symbol') || 'BTCUSDT').toUpperCase()
    const interval = search.get('interval') || '1h'
    const limit = Math.min(1000, Math.max(2, parseInt(search.get('limit') || '500', 10) || 500))
    const data = await binanceDirect<(string | number)[][]>(
      `/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`, 10_000)
    if (data && Array.isArray(data) && data.length) return res({ source: 'binance', data })
    return res({ source: 'demo', data: demoKlines(symbol, interval, limit) })
  }
  if (path === '/api/binance/symbols') {
    const all = await binanceDirect<TickerRow[]>('/api/v3/ticker/24hr', 600_000)
    if (Array.isArray(all)) {
      const usdt = all
        .filter((d) => d.symbol.endsWith('USDT') && !/UP|DOWN|BULL|BEAR/.test(d.symbol))
        .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
        .slice(0, 120)
        .map((d) => d.symbol)
      for (const s of ALWAYS) if (!usdt.includes(s)) usdt.unshift(s)
      return res({ source: 'binance', data: usdt })
    }
    return res({ source: 'demo', data: ALWAYS })
  }
  if (path === '/api/binance/ticker24') {
    if (search.get('all') === '1') {
      const quote = (search.get('quote') || 'USDT').toUpperCase()
      const limit = Math.min(120, Math.max(1, parseInt(search.get('limit') || '50', 10) || 50))
      const all = await binanceDirect<TickerRow[]>('/api/v3/ticker/24hr', 20_000)
      if (Array.isArray(all)) {
        const filtered = all
          .filter((t) => t.symbol.endsWith(quote) && !/UP|DOWN|BULL|BEAR/.test(t.symbol))
          .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
          .slice(0, limit)
        return res({ source: 'binance', data: filtered })
      }
      return res({ source: 'demo', data: ALWAYS.slice(0, limit).map((s) => demoTicker(s)) })
    }
    const param = search.get('symbols') || search.get('symbol') || ''
    let symbols: string[] = []
    try {
      const parsed = JSON.parse(param)
      if (Array.isArray(parsed)) symbols = parsed.map((s) => String(s).toUpperCase())
    } catch {
      if (param) symbols = [param.toUpperCase()]
    }
    if (!symbols.length) return res({ error: 'symbols required' }, 400)
    const data = await binanceDirect<TickerRow[]>(`/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`, 20_000)
    if (Array.isArray(data)) return res({ source: 'binance', data })
    // offline fallback: realistic per-symbol demo tickers
    return res({ source: 'demo', data: symbols.map((s) => demoTicker(s)) })
  }
  return res({ error: 'unknown binance endpoint' }, 404)
}

// ---- localStorage collections ----
interface ScriptRow { id: string; name: string; type: string; code: string; createdAt: string; updatedAt: string }

function scripts(): ScriptRow[] {
  return lsGet<ScriptRow[]>('pt-scripts', [])
}
function scriptVersions(): Record<string, { id: string; createdAt: string; code: string }[]> {
  return lsGet('pt-script-versions', {})
}

async function handleScripts(path: string, method: string, body: Json | null): Promise<Response> {
  const parts = path.split('/').filter(Boolean) // api scripts [id] [versions]
  if (parts.length === 2) {
    if (method === 'GET') {
      const list = scripts()
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(({ id, name, type, updatedAt }) => ({ id, name, type, updatedAt }))
      return res({ data: list })
    }
    if (method === 'POST') {
      const now = new Date().toISOString()
      const row: ScriptRow = {
        id: uid(),
        name: String(body?.name || 'Untitled').slice(0, 100),
        code: String(body?.code || ''),
        type: body?.type === 'strategy' ? 'strategy' : 'indicator',
        createdAt: now,
        updatedAt: now,
      }
      lsSet('pt-scripts', [...scripts(), row])
      return res({ data: row }, 201)
    }
  }
  if (parts.length >= 3) {
    const id = parts[2]
    const all = scripts()
    const idx = all.findIndex((s) => s.id === id)
    // versions endpoint
    if (parts[3] === 'versions') {
      const vers = scriptVersions()[id] || []
      if (method === 'GET') {
        return res({
          data: vers
            .slice()
            .reverse()
            .map((v) => ({ id: v.id, createdAt: v.createdAt, preview: (v.code.split('\n').find((l) => l.trim()) ?? '').slice(0, 80) })),
        })
      }
      if (method === 'POST') {
        const versionId = String(body?.versionId || '')
        const v = vers.find((x) => x.id === versionId)
        if (idx < 0 || !v) return res({ error: 'version not found' }, 404)
        const cur = all[idx]
        const map = scriptVersions()
        map[id] = [...(map[id] || []), { id: uid(), createdAt: new Date().toISOString(), code: cur.code }]
        lsSet('pt-script-versions', map)
        all[idx] = { ...cur, code: v.code, updatedAt: new Date().toISOString() }
        lsSet('pt-scripts', all)
        return res({ data: all[idx] })
      }
    }
    if (method === 'GET') {
      if (idx < 0) return res({ error: 'not found' }, 404)
      return res({ data: all[idx] })
    }
    if (method === 'PUT') {
      if (idx < 0) return res({ error: 'not found' }, 404)
      const cur = all[idx]
      const next = { ...cur }
      if (typeof body?.name === 'string') next.name = body.name.slice(0, 100)
      if (typeof body?.code === 'string') next.code = body.code
      if (body?.type === 'strategy' || body?.type === 'indicator') next.type = body.type
      next.updatedAt = new Date().toISOString()
      if (typeof body?.code === 'string' && body.code !== cur.code) {
        const map = scriptVersions()
        map[id] = [...(map[id] || []), { id: uid(), createdAt: new Date().toISOString(), code: cur.code }].slice(-30)
        lsSet('pt-script-versions', map)
      }
      all[idx] = next
      lsSet('pt-scripts', all)
      return res({ data: next })
    }
    if (method === 'DELETE') {
      lsSet('pt-scripts', all.filter((s) => s.id !== id))
      return res({ ok: true })
    }
  }
  return res({ error: 'unsupported' }, 405)
}

function handleWatchlist(method: string, search: URLSearchParams, body: Json | null): Response {
  const key = 'pt-watchlist'
  if (method === 'GET') return res({ data: lsGet<string[]>(key, []) })
  if (method === 'POST') {
    const sym = String(body?.symbol || '').toUpperCase()
    if (!sym) return res({ error: 'symbol is required' }, 400)
    const list = lsGet<string[]>(key, [])
    if (!list.includes(sym)) lsSet(key, [...list, sym])
    return res({ ok: true }, 201)
  }
  if (method === 'DELETE') {
    const sym = (search.get('symbol') || '').toUpperCase()
    lsSet(key, lsGet<string[]>(key, []).filter((s) => s !== sym))
    return res({ ok: true })
  }
  return res({ error: 'unsupported' }, 405)
}

interface AlertEventRow { id: string; price: number; createdAt: string; delivered?: string; message?: string }
interface AlertRow {
  id: string; symbol: string; interval: string; kind: string; threshold: number | null
  scriptId: string | null; conditionTitle: string | null; message: string | null
  logic: string; priceCond: string | null; priceValue: number | null
  notifyTelegram: boolean; notifyWebhook: boolean; enabled: boolean; status?: string
  lastTriggeredAt?: string | null; createdAt: string; events: AlertEventRow[]
}

async function handleAlerts(path: string, method: string, body: Json | null): Promise<Response> {
  const key = 'pt-alerts'
  const parts = path.split('/').filter(Boolean) // api alerts [id] [events]
  if (parts.length === 2) {
    if (method === 'GET') {
      const alerts = lsGet<AlertRow[]>(key, [])
      return res({ data: alerts.map((a) => ({ ...a, events: (a.events || []).slice(0, 5) })) })
    }
    if (method === 'POST') {
      const now = new Date().toISOString()
      const alert: AlertRow = {
        id: uid(),
        symbol: String(body?.symbol || '').toUpperCase(),
        interval: String(body?.interval || '15m'),
        kind: ['price_above', 'price_below', 'script_condition', 'ma_cross'].includes(String(body?.kind)) ? String(body?.kind) : 'price_above',
        threshold: typeof body?.threshold === 'number' ? (body.threshold as number) : null,
        scriptId: (body?.scriptId as string) || null,
        conditionTitle: (body?.conditionTitle as string) || null,
        message: (body?.message as string) || null,
        logic: body?.logic === 'all' ? 'all' : 'any',
        priceCond: body?.priceCond === 'above' || body?.priceCond === 'below' ? String(body.priceCond) : null,
        priceValue: typeof body?.priceValue === 'number' ? (body.priceValue as number) : null,
        notifyTelegram: Boolean(body?.notifyTelegram),
        notifyWebhook: Boolean(body?.notifyWebhook),
        enabled: true,
        status: 'active',
        createdAt: now,
        events: [],
      }
      lsSet(key, [alert, ...lsGet<AlertRow[]>(key, [])])
      return res({ data: alert }, 201)
    }
  }
  if (parts.length >= 3) {
    const id = parts[2]
    const alerts = lsGet<AlertRow[]>(key, [])
    const idx = alerts.findIndex((a) => a.id === id)
    if (parts[3] === 'events') {
      if (method === 'POST') {
        if (idx < 0) return res({ error: 'not found' }, 404)
        const alert = alerts[idx]
        const settings = lsGet<Json>('pt-settings', {})
        let delivered = ''
        const message = String(body?.message || 'PineTrader alert')
        // deliver straight from the browser (both APIs are CORS-friendly)
        if (alert.notifyTelegram && settings.telegramBotToken && settings.telegramChatId) {
          try {
            const r = await fetch(`https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                chat_id: settings.telegramChatId,
                text: `🔔 <b>PineTrader Pro</b>\n${alert.symbol} (${alert.interval})\n${message}\nPrice: ${body?.price ?? ''}`,
                parse_mode: 'HTML',
              }),
            })
            if (r.ok) delivered = 'telegram'
          } catch {}
        }
        if (alert.notifyWebhook && settings.webhookUrl) {
          try {
            const r = await fetch(String(settings.webhookUrl), {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ symbol: alert.symbol, interval: alert.interval, price: body?.price, message, source: 'PineTrader Pro (static)' }),
            })
            if (r.ok) delivered = delivered === 'telegram' ? 'both' : 'webhook'
          } catch {}
        }
        const ev: AlertEventRow = {
          id: uid(),
          price: typeof body?.price === 'number' ? (body.price as number) : 0,
          createdAt: new Date().toISOString(),
          delivered,
          message,
        }
        alerts[idx] = { ...alert, events: [ev, ...(alert.events || [])].slice(0, 30), lastTriggeredAt: ev.createdAt }
        lsSet(key, alerts)
        return res({ data: ev }, 201)
      }
      if (method === 'GET') {
        const alert = alerts[idx]
        return res({ data: alert ? (alert.events || []).slice(0, 20) : [] })
      }
    }
    if (method === 'PUT') {
      if (idx < 0) return res({ error: 'not found' }, 404)
      const a = { ...alerts[idx] }
      if (typeof body?.enabled === 'boolean') {
        a.enabled = body.enabled
        a.status = body.enabled ? 'active' : 'paused'
      }
      if (typeof body?.message === 'string') a.message = body.message
      if (typeof body?.lastTriggeredAt === 'string') a.lastTriggeredAt = body.lastTriggeredAt
      if (typeof body?.notifyTelegram === 'boolean') a.notifyTelegram = body.notifyTelegram
      if (typeof body?.notifyWebhook === 'boolean') a.notifyWebhook = body.notifyWebhook
      if (body?.logic === 'any' || body?.logic === 'all') a.logic = String(body.logic)
      if (body?.priceCond === 'above' || body?.priceCond === 'below' || body?.priceCond === null)
        a.priceCond = (body.priceCond as string | null) ?? null
      if (body?.priceValue === null || typeof body?.priceValue === 'number')
        a.priceValue = (body.priceValue as number | null) ?? null
      alerts[idx] = a
      lsSet(key, alerts)
      return res({ data: a })
    }
    if (method === 'DELETE') {
      lsSet(key, alerts.filter((a) => a.id !== id))
      return res({ ok: true })
    }
  }
  return res({ error: 'unsupported' }, 405)
}

function handleSettings(method: string, body: Json | null): Response {
  const key = 'pt-settings'
  if (method === 'GET') return res({ data: lsGet<Json>(key, {}) })
  if (method === 'PUT') {
    const cur = lsGet<Json>(key, {})
    lsSet(key, { ...cur, ...(body as Json) })
    return res({ ok: true })
  }
  return res({ error: 'unsupported' }, 405)
}

interface DrawingRow { id: string; symbol: string; interval: string; tool: string; points: string; text: string | null; color: string; createdAt: string }

function handleDrawings(path: string, method: string, search: URLSearchParams, body: Json | null): Response {
  const key = 'pt-drawings'
  const parts = path.split('/').filter(Boolean)
  if (parts.length === 2) {
    if (method === 'GET') {
      const sym = (search.get('symbol') || '').toUpperCase()
      const interval = search.get('interval') || ''
      const rows = lsGet<DrawingRow[]>(key, []).filter((d) => d.symbol === sym && d.interval === interval)
      return res({ data: rows })
    }
    if (method === 'POST') {
      const row: DrawingRow = {
        id: uid(),
        symbol: String(body?.symbol || '').toUpperCase(),
        interval: String(body?.interval || '1h'),
        tool: String(body?.tool || 'trend'),
        points: JSON.stringify(body?.points ?? []),
        text: typeof body?.text === 'string' ? body.text.slice(0, 200) : null,
        color: String(body?.color || '#2962FF'),
        createdAt: new Date().toISOString(),
      }
      lsSet(key, [...lsGet<DrawingRow[]>(key, []), row])
      return res({ data: row }, 201)
    }
  }
  if (parts.length === 3 && method === 'DELETE') {
    lsSet(key, lsGet<DrawingRow[]>(key, []).filter((d) => d.id !== parts[2]))
    return res({ ok: true })
  }
  return res({ error: 'unsupported' }, 405)
}

// ---- AI: call the user's provider straight from the browser ----
async function handleAI(body: Json): Promise<Response> {
  const settings = lsGet<Json>('pt-settings', {})
  const baseUrl = String(settings.aiBaseUrl || '').trim().replace(/\/+$/, '')
  const apiKey = String(settings.aiApiKey || '').trim()
  const model = String(settings.aiModel || '').trim()
  if (!baseUrl || !apiKey || !model || !/^https?:\/\//.test(baseUrl)) {
    return res({
      ok: false,
      error: 'static-mode-no-provider',
    }, 200)
  }
  const mode = (String(body.mode || 'chat')) as AiMode
  const messages = buildMessages(mode, body)
  const callLLM = async (msgs: { role: string; content: string }[]): Promise<string> => {
    const r = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: msgs, max_tokens: 4096, temperature: 0.7 }),
    })
    if (!r.ok) {
      const text = await r.text().catch(() => '')
      let detail = text.slice(0, 300)
      try {
        const j = JSON.parse(text)
        detail = j?.error?.message || j?.message || detail
      } catch {}
      throw new Error(`provider ${r.status}: ${detail || 'request failed'}`)
    }
    const j = await r.json()
    const content = j?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) throw new Error('empty AI response')
    return content
  }
  try {
    const content = await callLLM(messages)
    const finalContent = await selfHeal(callLLM, mode, messages, content)
    return res({ ok: true, data: { content: finalContent, mode } })
  } catch (e) {
    return res({ ok: false, error: e instanceof Error ? e.message : 'AI request failed' })
  }
}

async function handleTestAI(body: Json): Promise<Response> {
  const settings = lsGet<Json>('pt-settings', {})
  const baseUrl = String(body.baseUrl ?? settings.aiBaseUrl ?? '').trim().replace(/\/+$/, '')
  const apiKey = String(body.apiKey ?? settings.aiApiKey ?? '').trim()
  const model = String(body.model ?? settings.aiModel ?? '').trim()
  if (!baseUrl || !apiKey || !model || !/^https?:\/\//.test(baseUrl)) {
    return res({ ok: false, error: 'missing-fields', detail: 'Base URL, API key and model are all required' })
  }
  const started = Date.now()
  try {
    const r = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 5 }),
    })
    const ms = Date.now() - started
    if (r.ok) return res({ ok: true, ms, model })
    return res({ ok: false, error: `HTTP ${r.status}`, detail: (await r.text().catch(() => '')).slice(0, 200) })
  } catch (e) {
    return res({ ok: false, error: 'network', detail: e instanceof Error ? e.message : 'request failed' })
  }
}

async function handleTestNotify(body: Json): Promise<Response> {
  const settings = lsGet<Json>('pt-settings', {})
  const results: Record<string, boolean | string> = {}
  const channel = body?.channel === 'webhook' ? 'webhook' : 'telegram'
  if (channel === 'telegram') {
    const token = String(body?.telegramBotToken ?? settings.telegramBotToken ?? '').trim()
    const chatId = String(body?.telegramChatId ?? settings.telegramChatId ?? '').trim()
    if (!token || !chatId) return res({ error: 'telegram_not_configured' }, 400)
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: '🚀 <b>PineTrader Pro</b>\nTelegram connection is working. Alerts will arrive here.', parse_mode: 'HTML' }),
      })
      results.telegram = r.ok
      if (!r.ok) results.telegramDetail = `HTTP ${r.status}`
    } catch (e) {
      results.telegram = false
      results.telegramDetail = e instanceof Error ? e.message : 'failed'
    }
  } else {
    const url = String(body?.webhookUrl ?? settings.webhookUrl ?? '').trim()
    if (!url) return res({ error: 'webhook_not_configured' }, 400)
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'PineTrader Pro webhook test', source: 'static' }),
      })
      results.webhook = r.ok
      if (!r.ok) results.webhookDetail = `HTTP ${r.status}`
    } catch (e) {
      results.webhook = false
      results.webhookDetail = e instanceof Error ? e.message : 'failed'
    }
  }
  return res({ ok: Object.values(results).every((v) => v !== false), results })
}

// ---- installer ----
let installed = false
export function installStaticShim() {
  if (!IS_STATIC || installed || typeof window === 'undefined') return
  installed = true
  const orig = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const base = url.split('?')[0]
    const search = new URLSearchParams(url.includes('?') ? url.slice(url.indexOf('?') + 1) : '')
    const method = (init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET') || 'GET').toUpperCase()
    let body: Json | null = null
    if (init?.body && typeof init.body === 'string') {
      try {
        body = JSON.parse(init.body)
      } catch {
        body = null
      }
    }
    if (!base.startsWith('/api/')) return orig(input as RequestInfo, init)
    try {
      if (base.startsWith('/api/binance/')) return await handleBinance(base, search)
      if (base.startsWith('/api/scripts')) return await handleScripts(base, method, body)
      if (base.startsWith('/api/watchlist')) return handleWatchlist(method, search, body)
      if (base.startsWith('/api/alerts')) return await handleAlerts(base, method, body)
      if (base.startsWith('/api/drawings')) return handleDrawings(base, method, search, body)
      if (base === '/api/settings/test-ai') return await handleTestAI(body ?? {})
      if (base === '/api/settings/test-notify') return await handleTestNotify(body ?? {})
      if (base.startsWith('/api/settings')) return handleSettings(method, body)
      if (base.startsWith('/api/ai')) return await handleAI(body ?? {})
      return res({ error: 'not available in static mode', path: base }, 404)
    } catch (e) {
      return res({ error: e instanceof Error ? e.message : 'shim error' }, 500)
    }
  }
}

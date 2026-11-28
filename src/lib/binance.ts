// Shared Binance data access with in-memory caching + demo fallback
import { NextResponse } from 'next/server'

const BINANCE_HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com']

interface CacheEntry {
  data: unknown
  ts: number
}

const cache = new Map<string, CacheEntry>()

export function getCached<T>(key: string, ttlMs: number): T | null {
  const e = cache.get(key)
  if (e && Date.now() - e.ts < ttlMs) return e.data as T
  return null
}

export function setCached(key: string, data: unknown) {
  cache.set(key, { data, ts: Date.now() })
  // simple eviction
  if (cache.size > 500) {
    const first = cache.keys().next().value
    if (first) cache.delete(first)
  }
}

export async function binanceFetch<T>(path: string, timeoutMs = 8000): Promise<T | null> {
  for (const host of BINANCE_HOSTS) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      const res = await fetch(host + path, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
        cache: 'no-store',
      })
      clearTimeout(timer)
      if (!res.ok) continue
      return (await res.json()) as T
    } catch {
      continue
    }
  }
  return null
}

// ---------- demo data fallback ----------

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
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

export const INTERVAL_MS: Record<string, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
}

export function demoKlines(symbol: string, interval: string, limit: number) {
  const symSeed = symbol.split('').reduce((a, c) => a + c.charCodeAt(0), 1234)
  const base = DEMO_BASE_PRICES[symbol] ?? 100 + (symSeed % 90)
  const step = INTERVAL_MS[interval] ?? 3_600_000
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
      vol = vol * (1 + (hash(lastIdx * 101 + tick) - 0.5) * 0.2)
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

export function demoTicker(symbol: string) {
  const rand = mulberry32(
    symbol.split('').reduce((a, c) => a + c.charCodeAt(0) * 7, 99)
  )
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

export function jsonError(message: string, status = 500) {
  return NextResponse.json({ error: message }, { status })
}

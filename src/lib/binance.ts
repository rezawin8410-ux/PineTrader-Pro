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
  const rand = mulberry32(
    symbol.split('').reduce((a, c) => a + c.charCodeAt(0), 1234) + interval.length
  )
  const base = DEMO_BASE_PRICES[symbol] ?? 100 + (symbol.charCodeAt(0) % 90)
  const step = INTERVAL_MS[interval] ?? 3_600_000
  const now = Date.now()
  const t0 = Math.floor(now / step) * step - (limit - 1) * step
  let price = base
  const out: (string | number)[][] = []
  for (let i = 0; i < limit; i++) {
    const drift = Math.sin(i / 18) * base * 0.004
    const open = price
    const close = Math.max(1, open + (rand() - 0.5) * base * 0.012 + drift)
    const high = Math.max(open, close) + rand() * base * 0.004
    const low = Math.min(open, close) - rand() * base * 0.004
    const vol = 500 + rand() * 2500
    const time = t0 + i * step
    out.push([
      time,
      open.toFixed(8),
      high.toFixed(8),
      low.toFixed(8),
      close.toFixed(8),
      vol.toFixed(8),
      time + step - 1,
      (vol * close).toFixed(8),
      300 + Math.floor(rand() * 200),
      (vol / 2).toFixed(8),
      (vol * close / 2).toFixed(8),
      '0',
    ])
    price = close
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

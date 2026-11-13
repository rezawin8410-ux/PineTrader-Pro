// GET /api/binance/klines?symbol=BTCUSDT&interval=1h&limit=500
import { NextRequest, NextResponse } from 'next/server'
import { binanceFetch, getCached, setCached, demoKlines } from '@/lib/binance'

export const dynamic = 'force-dynamic'

const VALID_INTERVALS = new Set([
  '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w',
])

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const symbol = (sp.get('symbol') || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const interval = sp.get('interval') || '1h'
  const limit = Math.min(1000, Math.max(50, parseInt(sp.get('limit') || '500', 10) || 500))

  if (!VALID_INTERVALS.has(interval)) {
    return NextResponse.json({ error: 'invalid interval' }, { status: 400 })
  }

  const cacheKey = `kl:${symbol}:${interval}:${limit}`
  const cached = getCached<unknown>(cacheKey, 10_000)
  if (cached) {
    return NextResponse.json({ source: 'cache', data: cached })
  }

  const data = await binanceFetch<(string | number)[][]>(
    `/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`
  )

  if (data && Array.isArray(data) && data.length > 0) {
    setCached(cacheKey, data)
    return NextResponse.json({ source: 'binance', data })
  }

  // fallback: deterministic demo data
  const demo = demoKlines(symbol, interval, limit)
  setCached(cacheKey, demo)
  return NextResponse.json({ source: 'demo', data: demo })
}

// GET /api/binance/ticker24?symbols=["BTCUSDT","ETHUSDT"] or ?symbol=BTCUSDT
import { NextRequest, NextResponse } from 'next/server'
import { binanceFetch, getCached, setCached, demoTicker } from '@/lib/binance'

export const dynamic = 'force-dynamic'

interface TickerResp {
  symbol: string
  lastPrice: string
  priceChangePercent: string
  highPrice: string
  lowPrice: string
  quoteVolume: string
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const symbolsParam = sp.get('symbols') || sp.get('symbol') || ''
  let symbols: string[] = []
  try {
    const parsed = JSON.parse(symbolsParam)
    if (Array.isArray(parsed)) symbols = parsed.map((s) => String(s).toUpperCase())
    else symbols = [String(parsed).toUpperCase()]
  } catch {
    symbols = symbolsParam
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  }
  if (symbols.length === 0) symbols = ['BTCUSDT']
  symbols = symbols.slice(0, 60)

  const cacheKey = `tk:${symbols.join(',')}`
  const cached = getCached<TickerResp[]>(cacheKey, 5_000)
  if (cached) return NextResponse.json({ source: 'cache', data: cached })

  const data = await binanceFetch<TickerResp[]>(
    `/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`
  )

  if (Array.isArray(data) && data.length > 0) {
    setCached(cacheKey, data)
    return NextResponse.json({ source: 'binance', data })
  }

  const demo = symbols.map(demoTicker)
  setCached(cacheKey, demo)
  return NextResponse.json({ source: 'demo', data: demo })
}

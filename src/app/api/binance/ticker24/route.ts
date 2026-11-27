// GET /api/binance/ticker24?symbols=["BTCUSDT","ETHUSDT"] or ?symbol=BTCUSDT or ?all=1&quote=USDT&limit=50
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

  // full market mode: top-N by 24h quote volume for one quote asset
  if (sp.get('all') === '1') {
    const quote = (sp.get('quote') || 'USDT').toUpperCase()
    const limit = Math.min(120, Math.max(1, parseInt(sp.get('limit') || '50', 10) || 50))
    const cacheKey = `tk-all:${quote}:${limit}`
    const cached = getCached<TickerResp[]>(cacheKey, 20_000)
    if (cached) return NextResponse.json({ source: 'cache', data: cached })
    const all = await binanceFetch<TickerResp[]>('/api/v3/ticker/24hr')
    if (Array.isArray(all) && all.length > 0) {
      const filtered = all
        .filter((t) => t.symbol.endsWith(quote) && !/UP|DOWN|BULL|BEAR/.test(t.symbol))
        .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
        .slice(0, limit)
      setCached(cacheKey, filtered)
      return NextResponse.json({ source: 'binance', data: filtered })
    }
    // demo fallback: top symbols from the demo price table
    const demo = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'DOTUSDT']
      .slice(0, limit)
      .map(demoTicker)
    setCached(cacheKey, demo)
    return NextResponse.json({ source: 'demo', data: demo })
  }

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

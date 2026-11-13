// GET /api/binance/symbols — top USDT pairs by quote volume
import { NextResponse } from 'next/server'
import { binanceFetch, getCached, setCached } from '@/lib/binance'

export const dynamic = 'force-dynamic'

interface TickerRow {
  symbol: string
  quoteVolume: string
  count: number
}

const ALWAYS_INCLUDE = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT']

export async function GET() {
  const cached = getCached<string[]>(`sy:all`, 600_000)
  if (cached) return NextResponse.json({ source: 'cache', data: cached })

  const data = await binanceFetch<TickerRow[]>('/api/v3/ticker/24hr')

  if (Array.isArray(data)) {
    const usdt = data
      .filter((d) => d.symbol.endsWith('USDT') && !d.symbol.includes('UP') && !d.symbol.includes('DOWN') && !d.symbol.includes('BULL') && !d.symbol.includes('BEAR'))
      .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
      .slice(0, 120)
      .map((d) => d.symbol)
    for (const s of ALWAYS_INCLUDE) {
      if (!usdt.includes(s)) usdt.unshift(s)
    }
    setCached(`sy:all`, usdt)
    return NextResponse.json({ source: 'binance', data: usdt })
  }

  const fallback = ALWAYS_INCLUDE
  setCached(`sy:all`, fallback)
  return NextResponse.json({ source: 'demo', data: fallback })
}

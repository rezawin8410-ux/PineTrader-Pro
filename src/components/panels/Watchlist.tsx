'use client'

// Watchlist — multi-symbol prices, sparklines, trend scan
import { useEffect, useRef, useState, useCallback } from 'react'
import { useApp } from '@/lib/store/app'
import { fmtPrice } from '@/lib/store/klines'
import { runPineScript } from '@/lib/pine/engine'
import type { Bar } from '@/lib/pine/types'
import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Plus, Search, X, Loader2, TrendingUp, TrendingDown } from 'lucide-react'

interface Ticker {
  symbol: string
  lastPrice: string
  priceChangePercent: string
  highPrice: string
  lowPrice: string
}

interface WatchRow {
  symbol: string
  ticker?: Ticker
  spark: number[]
  rsi: number | null
  trend: 'up' | 'down' | 'flat'
  dirLoading: boolean
}

const DEFAULT_LIST = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT']

function Sparkline({ data, up }: { data: number[]; up: boolean }) {
  if (data.length < 2) return <div className="h-8 w-24" />
  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1
  const pts = data
    .map((v, i) => `${((i / (data.length - 1)) * 96).toFixed(1)},${(32 - ((v - min) / range) * 30).toFixed(1)}`)
    .join(' ')
  return (
    <svg viewBox="0 0 96 32" className="h-8 w-24" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={up ? '#26a69a' : '#f23645'} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function Watchlist() {
  const lang = useApp((s) => s.lang)
  const setSymbol = useApp((s) => s.setSymbol)
  const setInterval = useApp((s) => s.setInterval)
  const [symbols, setSymbols] = useState<string[]>([])
  const [rows, setRows] = useState<WatchRow[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState('')
  const [allSymbols, setAllSymbols] = useState<string[]>([])
  const [scanning, setScanning] = useState(false)
  const scanningRef = useRef(false)
  const rowRefs = useRef<Map<string, WatchRow>>(new Map())

  // load persisted watchlist
  useEffect(() => {
    fetch('/api/watchlist')
      .then((r) => r.json())
      .then((j) => {
        const list: string[] = j.data || []
        if (list.length === 0) {
          // seed defaults
          for (const s of DEFAULT_LIST) {
            fetch('/api/watchlist', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ symbol: s }),
            }).catch(() => {})
          }
          setSymbols(DEFAULT_LIST)
        } else {
          setSymbols(list)
        }
        setLoading(false)
      })
      .catch(() => {
        setSymbols(DEFAULT_LIST)
        setLoading(false)
      })
  }, [])

  // symbol universe for search
  useEffect(() => {
    if (!adding) return
    fetch('/api/binance/symbols')
      .then((r) => r.json())
      .then((j) => setAllSymbols(j.data || []))
      .catch(() => {})
  }, [adding])

  // tickers + sparklines poll
  const tick = useCallback(async () => {
    const list = rowRefs.current.size ? [...rowRefs.current.keys()] : symbols
    if (list.length === 0) return
    try {
      const res = await fetch(`/api/binance/ticker24?symbols=${encodeURIComponent(JSON.stringify(list))}`)
      const j = await res.json()
      const tickers: Ticker[] = j.data || []
      setRows((prev) => {
        const bySym = new Map(prev.map((r) => [r.symbol, r]))
        return tickers.map((tk) => {
          const existing = bySym.get(tk.symbol)
          const last = parseFloat(tk.lastPrice)
          const spark = existing?.spark ?? []
          const newSpark = [...spark.slice(-47), last]
          return {
            symbol: tk.symbol,
            ticker: tk,
            spark: newSpark,
            rsi: existing?.rsi ?? null,
            trend: existing?.trend ?? 'flat',
            dirLoading: existing?.dirLoading ?? true,
          }
        })
      })
    } catch {}
  }, [symbols])

  useEffect(() => {
    const t0 = window.setTimeout(() => tick(), 0)
    const id = window.setInterval(() => tick(), 8000)
    return () => {
      window.clearTimeout(t0)
      window.clearInterval(id)
    }
  }, [tick])

  // trend scan: EMA20 vs EMA50 + RSI per symbol (staggered)
  const scan = useCallback(async () => {
    scanningRef.current = true
    setScanning(true)
    const current = rowRefs.current.size ? [...rowRefs.current.keys()] : symbols
    for (const sym of current) {
      try {
        const res = await fetch(`/api/binance/klines?symbol=${sym}&interval=1h&limit=200`)
        const j = await res.json()
        if (!j.data) continue
        const bars: Bar[] = j.data.map((r: (string | number)[]) => ({
          time: Math.floor(Number(r[0]) / 1000),
          open: parseFloat(String(r[1])),
          high: parseFloat(String(r[2])),
          low: parseFloat(String(r[3])),
          close: parseFloat(String(r[4])),
          volume: parseFloat(String(r[5])),
        }))
        const scriptRes = runPineScript(
          `//@version=5
indicator("Scan")
f = ta.ema(close, 20)
s = ta.ema(close, 50)
r = ta.rsi(close, 14)
plot(f > s ? 1 : 0, "Trend")
plot(r, "RSI")`,
          bars
        )
        if (scriptRes.ok) {
          const trendVal = scriptRes.plots[0]?.data[scriptRes.plots[0].data.length - 1]
          const rsiVal = scriptRes.plots[1]?.data[scriptRes.plots[1].data.length - 1]
          setRows((prev) =>
            prev.map((row) =>
              row.symbol === sym
                ? {
                    ...row,
                    trend: trendVal === 1 ? 'up' : trendVal === 0 ? 'down' : 'flat',
                    rsi: typeof rsiVal === 'number' ? rsiVal : null,
                    dirLoading: false,
                  }
                : row
            )
          )
        }
      } catch {}
    }
    setScanning(false)
    scanningRef.current = false
  }, [symbols])

  useEffect(() => {
    if (symbols.length === 0) return
    const t0 = setTimeout(() => {
      if (!scanningRef.current) scan()
    }, 0)
    return () => clearTimeout(t0)
  }, [symbols])

  const addSymbol = async (sym: string) => {
    const s = sym.toUpperCase()
    if (symbols.includes(s)) return
    await fetch('/api/watchlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ symbol: s }),
    }).catch(() => {})
    const newSymbols = [...symbols, s]
    setSymbols(newSymbols)
    rowRefs.current = new Map(newSymbols.map((x) => [x, { symbol: x, spark: [], rsi: null, trend: 'flat', dirLoading: true } as WatchRow]))
    setAdding(false)
    setSearch('')
    toast.success(`${s} → ${t('watchlist', lang)}`)
  }

  const removeSymbol = async (sym: string) => {
    await fetch(`/api/watchlist?symbol=${sym}`, { method: 'DELETE' }).catch(() => {})
    setSymbols((prev) => prev.filter((s) => s !== sym))
    setRows((prev) => prev.filter((r) => r.symbol !== sym))
  }

  const filtered = allSymbols.filter((s) => search && s.includes(search.toUpperCase())).slice(0, 20)
  const rowsSorted = [...rows].sort((a, b) => {
    const ai = symbols.indexOf(a.symbol)
    const bi = symbols.indexOf(b.symbol)
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
  })

  return (
    <div className="flex h-full flex-col gap-2 overflow-y-auto p-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold">
          {t('watchlist', lang)} <span className="text-muted-foreground">({symbols.length})</span>
        </p>
        <div className="flex gap-1.5">
          <button
            onClick={scan}
            disabled={scanning}
            className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70 disabled:opacity-50"
          >
            {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingUp className="h-3.5 w-3.5" />}
            {t('trendScan', lang)}
          </button>
          <button
            onClick={() => setAdding((v) => !v)}
            className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-white hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('addSymbol', lang)}
          </button>
        </div>
      </div>

      {adding && (
        <div className="rounded-lg bg-card p-2.5">
          <div className="relative">
            <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchSymbol', lang)}
              className="h-9 w-full rounded-md bg-secondary ps-8 pe-3 text-xs outline-none"
              dir="ltr"
              autoFocus
            />
          </div>
          {filtered.length > 0 && (
            <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {filtered.map((s) => (
                <button
                  key={s}
                  onClick={() => addSymbol(s)}
                  className="rounded-md bg-secondary/70 px-2 py-1.5 text-[11px] hover:bg-primary hover:text-white"
                  dir="ltr"
                >
                  {s.replace('USDT', '/USDT')}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : rowsSorted.length === 0 ? (
        <p className="py-10 text-center text-xs text-muted-foreground">{t('noWatchlist', lang)}</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {rowsSorted.map((row) => {
            const chg = row.ticker ? parseFloat(row.ticker.priceChangePercent) : 0
            const up = chg >= 0
            return (
              <div
                key={row.symbol}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSymbol(row.symbol)
                  toast.success(`${row.symbol.replace('USDT', '/USDT')} → ${t('chart', lang)}`)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSymbol(row.symbol)
                    toast.success(`${row.symbol.replace('USDT', '/USDT')} → ${t('chart', lang)}`)
                  }
                }}
                className="flex cursor-pointer items-center gap-3 rounded-lg bg-card p-2.5 text-start transition-colors hover:bg-secondary/60 focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold" dir="ltr">
                    {row.symbol.replace('USDT', '/USDT')}
                    <span className="ms-1.5 text-[9px] font-normal text-muted-foreground">USDT</span>
                  </p>
                  <p className="text-sm font-semibold tabular-nums" dir="ltr">
                    {row.ticker ? fmtPrice(parseFloat(row.ticker.lastPrice)) : '...'}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <span
                      className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums', up ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400')}
                      dir="ltr"
                    >
                      {up ? '+' : ''}
                      {chg.toFixed(2)}%
                    </span>
                    {!row.dirLoading && row.rsi !== null && (
                      <span className="text-[10px] text-muted-foreground" dir="ltr">
                        RSI {row.rsi.toFixed(0)}
                      </span>
                    )}
                    {!row.dirLoading && row.trend !== 'flat' && (
                      <span className={cn('flex items-center gap-0.5 text-[10px] font-medium', row.trend === 'up' ? 'text-green-400' : 'text-red-400')}>
                        {row.trend === 'up' ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        {row.trend === 'up' ? (lang === 'fa' ? 'صعودی' : 'Bullish') : lang === 'fa' ? 'نزولی' : 'Bearish'}
                      </span>
                    )}
                  </div>
                </div>
                <Sparkline data={row.spark} up={up} />
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    removeSymbol(row.symbol)
                  }}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t('remove', lang)}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

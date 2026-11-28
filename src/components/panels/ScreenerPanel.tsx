'use client'

// Market screener — run a script across top Binance pairs, heatmap, watchlist signal hunt
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { PINE_TEMPLATES } from '@/lib/pine/examples'
import { runPineScript } from '@/lib/pine/engine'
import type { Bar } from '@/lib/pine/types'
import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { fmtPrice, fmtCompact } from '@/lib/store/klines'
import { cn } from '@/lib/utils'
import { Radar, Loader2, Table2, Grid3x3, Radar as RadarIcon, TrendingUp, TrendingDown, Minus, Sparkles } from 'lucide-react'
import { askAI } from '@/lib/ai'
import { AiDialog } from '@/components/panels/AiShared'

interface TickerRow {
  symbol: string
  lastPrice: string
  priceChangePercent: string
  quoteVolume: string
}

interface ScanRow {
  symbol: string
  price: number
  changePct: number
  volume: number
  signal: 'buy' | 'sell' | 'neutral'
  signalTitle: string
  values: string[]
}

type View = 'table' | 'heatmap'

const SIGNAL_TIMEOUT = 60_000

async function fetchBars(symbol: string, interval: string, limit = 200): Promise<Bar[] | null> {
  try {
    const res = await fetch(`/api/binance/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`, { cache: 'no-store' })
    const j = await res.json()
    if (!j.data) return null
    return (j.data as (string | number)[][]).map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: parseFloat(String(r[1])),
      high: parseFloat(String(r[2])),
      low: parseFloat(String(r[3])),
      close: parseFloat(String(r[4])),
      volume: parseFloat(String(r[5])),
    }))
  } catch {
    return null
  }
}

export function ScreenerPanel() {
  const lang = useApp((s) => s.lang)
  const setSymbol = useApp((s) => s.setSymbol)
  const setTab = useApp((s) => s.setTab)
  const interval = useApp((s) => s.interval)
  const setTf = useApp((s) => s.setInterval)

  const [view, setView] = useState<View>('table')
  const [scriptKey, setScriptKey] = useState('tpl:multi-signal-panel')
  const [limit, setLimit] = useState(50)
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [rows, setRows] = useState<ScanRow[]>([])
  const [dataSource, setDataSource] = useState<'binance' | 'demo'>('binance')
  const [savedScripts, setSavedScripts] = useState<{ id: string; name: string }[]>([])
  const [huntOn, setHuntOn] = useState(false)
  const [lastScanMs, setLastScanMs] = useState(0)
  const [showAiScan, setShowAiScan] = useState(false)

  const huntRef = useRef(false)
  const lastSignalsRef = useRef<Map<string, string>>(new Map())

  useEffect(() => {
    fetch('/api/scripts')
      .then((r) => r.json())
      .then((j) => setSavedScripts(j.data || []))
      .catch(() => {})
    const saved = window.localStorage.getItem('pt-screener-script')
    if (saved) setScriptKey(saved)
  }, [])

  const resolveScript = useCallback(
    (key: string): { name: string; code: string } | null => {
      if (key.startsWith('tpl:')) {
        const tpl = PINE_TEMPLATES.find((x) => x.id === key.slice(4))
        return tpl ? { name: tpl.name, code: tpl.code } : null
      }
      const saved = savedScripts.find((s) => s.id === key)
      return saved ? { name: saved.name, code: '' } : null // code fetched separately
    },
    [savedScripts]
  )

  const scanSymbol = useCallback(
    async (symbol: string, code: string, interval: string): Promise<ScanRow | null> => {
      const bars = await fetchBars(symbol, interval, 220)
      if (!bars || bars.length < 30) return null
      const res = runPineScript(code, bars, { symbol, timeFrame: interval })
      if (!res.ok) return null
      let signal: ScanRow['signal'] = 'neutral'
      let signalTitle = ''
      for (const cond of res.alertConditions) {
        const last = cond.data[cond.data.length - 1]
        const prev = cond.data[cond.data.length - 2]
        if (last === true && prev !== true) {
          const tl = cond.title.toLowerCase()
          signal = /bull|buy|long|up/.test(tl) ? 'buy' : /bear|sell|short|down/.test(tl) ? 'sell' : 'buy'
          signalTitle = cond.title
          break
        }
      }
      if (signal === 'neutral' && res.firedAlerts.length > 0) {
        signal = 'buy'
        signalTitle = res.firedAlerts[res.firedAlerts.length - 1].message.slice(0, 30)
      }
      const values = res.plots
        .slice(0, 2)
        .map((p) => {
          const v = p.data[p.data.length - 1]
          return v === null || v === undefined ? '' : fmtPrice(v)
        })
        .filter(Boolean)
      return {
        symbol,
        price: bars[bars.length - 1].close,
        changePct: ((bars[bars.length - 1].close - bars[Math.max(0, bars.length - 25)].close) /
          bars[Math.max(0, bars.length - 25)].close) * 100,
        volume: bars[bars.length - 1].volume,
        signal,
        signalTitle,
        values,
      }
    },
    []
  )

  const runScan = useCallback(async () => {
    const script = resolveScript(scriptKey)
    if (!script) return
    let code = script.code
    if (!code) {
      const r = await fetch(`/api/scripts/${scriptKey}`).then((x) => x.json()).catch(() => null)
      code = r?.data?.code
    }
    if (!code) {
      toast.error(lang === 'fa' ? 'اسکریپت پیدا نشد' : 'Script not found')
      return
    }
    window.localStorage.setItem('pt-screener-script', scriptKey)
    setScanning(true)
    setProgress(0)
    const t0 = Date.now()
    try {
      const tickRes = await fetch(`/api/binance/ticker24?all=1&quote=USDT&limit=${limit}`).then((r) => r.json())
      const tickers: TickerRow[] = tickRes.data || []
      setDataSource(tickRes.source === 'demo' ? 'demo' : 'binance')
      const out: ScanRow[] = []
      const CHUNK = 6
      for (let i = 0; i < tickers.length; i += CHUNK) {
        const chunk = tickers.slice(i, i + CHUNK)
        const results = await Promise.all(
          chunk.map((tk) => scanSymbol(tk.symbol, code, interval))
        )
        for (let k = 0; k < chunk.length; k++) {
          const row = results[k]
          if (row) {
            row.changePct = parseFloat(chunk[k].priceChangePercent)
            row.volume = parseFloat(chunk[k].quoteVolume)
            out.push(row)
          }
        }
        setProgress(Math.min(100, Math.round(((i + CHUNK) / tickers.length) * 100)))
      }
      // sort: signals first, then by 24h change
      const rank = (r: ScanRow) => (r.signal === 'buy' ? 2 : r.signal === 'sell' ? 1 : 0)
      out.sort((a, b) => rank(b) - rank(a) || b.changePct - a.changePct)
      setRows(out)
      setLastScanMs(Date.now() - t0)
    } catch {
      toast.error(t('error', lang))
    } finally {
      setScanning(false)
    }
  }, [scriptKey, resolveScript, limit, interval, scanSymbol, lang])

  // ---- watchlist signal hunt ----
  const huntScan = useCallback(async () => {
    if (!huntRef.current) return
    const script = resolveScript(scriptKey)
    if (!script) return
    let code = script.code
    if (!code) {
      const r = await fetch(`/api/scripts/${scriptKey}`).then((x) => x.json()).catch(() => null)
      code = r?.data?.code
    }
    if (!code) return
    try {
      const wl = await fetch('/api/watchlist').then((r) => r.json())
      const symbols: string[] = (wl.data || []).map((w: { symbol: string }) => w.symbol)
      for (const sym of symbols) {
        const row = await scanSymbol(sym, code, interval)
        if (!row || row.signal === 'neutral') continue
        const label = row.signalTitle || row.signal
        const prev = lastSignalsRef.current.get(sym)
        lastSignalsRef.current.set(sym, label)
        if (prev !== label) {
          toast.success(`${t('huntSignal', lang)} — ${sym}`, {
            description: `${row.signal === 'buy' ? '▲' : '▼'} ${label} @ ${fmtPrice(row.price)}`,
            duration: 10000,
          })
        }
      }
    } catch {}
  }, [scriptKey, resolveScript, interval, scanSymbol, lang])

  useEffect(() => {
    huntRef.current = huntOn
    if (!huntOn) return
    const id = setInterval(huntScan, SIGNAL_TIMEOUT)
    return () => clearInterval(id)
  }, [huntOn, huntScan])

  const openChart = (sym: string) => {
    setSymbol(sym)
    setTab('chart')
  }

  const heatColor = (pct: number) => {
    const clamped = Math.max(-6, Math.min(6, pct))
    const alpha = 0.15 + (Math.abs(clamped) / 6) * 0.75
    return clamped >= 0 ? `rgba(38,166,154,${alpha})` : `rgba(242,54,69,${alpha})`
  }

  const scriptOptions = [
    ...savedScripts.map((s) => ({ key: s.id, label: `★ ${s.name}` })),
    ...PINE_TEMPLATES.filter((tp) => tp.kind === 'indicator').map((tp) => ({
      key: `tpl:${tp.id}`,
      label: lang === 'fa' ? tp.nameFa : tp.name,
    })),
  ]

  return (
    <div className="flex h-full flex-col gap-2 overflow-y-auto p-2">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={scriptKey}
          onChange={(e) => setScriptKey(e.target.value)}
          className="h-8 max-w-44 rounded-md bg-secondary px-2 text-xs outline-none"
          dir="ltr"
          title={t('script', lang)}
        >
          {scriptOptions.map((o) => (
            <option key={o.key} value={o.key} className="bg-card">
              {o.label}
            </option>
          ))}
        </select>
        <select
          value={interval}
          onChange={(e) => setTf(e.target.value)}
          className="h-8 rounded-md bg-secondary px-2 text-xs outline-none"
          dir="ltr"
          title={t('timeframes', lang)}
        >
          {['15m', '1h', '4h', '1d'].map((x) => (
            <option key={x} value={x} className="bg-card">{x}</option>
          ))}
        </select>
        <select
          value={limit}
          onChange={(e) => setLimit(Number(e.target.value))}
          className="h-8 rounded-md bg-secondary px-2 text-xs outline-none"
          dir="ltr"
          title={t('topCoins', lang)}
        >
          {[30, 50, 80].map((x) => (
            <option key={x} value={x} className="bg-card">Top {x}</option>
          ))}
        </select>
        <button
          onClick={runScan}
          disabled={scanning}
          className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-50"
        >
          {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
          {scanning ? `${t('scanning', lang)} ${progress}%` : t('runScan', lang)}
        </button>
        <button
          onClick={() => setShowAiScan(true)}
          disabled={rows.length === 0 || scanning}
          className="flex h-8 items-center gap-1.5 rounded-md bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-600/90 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t('aiScanBtn', lang)}
        </button>
        <div className="flex items-center gap-0.5 rounded-md bg-secondary p-0.5">
          <button
            onClick={() => setView('table')}
            className={cn('flex h-7 w-8 items-center justify-center rounded', view === 'table' ? 'bg-primary text-white' : 'text-muted-foreground')}
            title={t('results', lang)}
          >
            <Table2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setView('heatmap')}
            className={cn('flex h-7 w-8 items-center justify-center rounded', view === 'heatmap' ? 'bg-primary text-white' : 'text-muted-foreground')}
            title={t('heatmap', lang)}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
          </button>
        </div>
        {dataSource === 'demo' && (
          <span className="rounded bg-yellow-500/15 px-2 py-1 text-[10px] font-medium text-yellow-500">{t('demoData', lang)}</span>
        )}
        {lastScanMs > 0 && (
          <span className="text-[10px] text-muted-foreground" dir="ltr">
            {t('scanTime', lang)}: {(lastScanMs / 1000).toFixed(1)}s
          </span>
        )}
      </div>

      <p className="text-[11px] text-muted-foreground">{t('screenerIntro', lang)}</p>

      {/* signal hunt */}
      <div className="flex items-center gap-2 rounded-lg bg-card p-2.5">
        <RadarIcon className={cn('h-4 w-4 shrink-0', huntOn ? 'animate-pulse text-green-400' : 'text-muted-foreground')} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold">{t('watchlistHunt', lang)}</p>
          <p className="text-[10px] leading-4 text-muted-foreground">{t('huntDesc', lang)}</p>
        </div>
        <button
          onClick={() => {
            const next = !huntOn
            setHuntOn(next)
            if (next) huntScan()
          }}
          className={cn(
            'rounded-md px-3 py-1.5 text-[11px] font-bold',
            huntOn ? 'bg-green-600 text-white' : 'bg-secondary text-muted-foreground'
          )}
        >
          {huntOn ? t('huntOn', lang) : t('huntOff', lang)}
        </button>
      </div>

      {/* results */}
      {rows.length === 0 && !scanning ? (
        <div className="flex flex-col items-center gap-2 py-14 text-muted-foreground">
          <Radar className="h-8 w-8 opacity-40" />
          <p className="text-xs">{t('noResults', lang)}</p>
        </div>
      ) : view === 'table' ? (
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="max-h-[60vh] overflow-y-auto">
            <table className="w-full text-[11px] tabular-nums" dir="ltr">
              <thead className="sticky top-0 z-10 bg-secondary text-muted-foreground">
                <tr>
                  <th className="p-2 text-start font-medium">#</th>
                  <th className="p-2 text-start font-medium">Symbol</th>
                  <th className="p-2 text-end font-medium">{t('price', lang)}</th>
                  <th className="p-2 text-end font-medium">{t('change24h', lang)}</th>
                  <th className="p-2 text-end font-medium">Vol</th>
                  <th className="p-2 text-center font-medium">{t('signal', lang)}</th>
                  <th className="p-2 text-end font-medium">Values</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr
                    key={r.symbol}
                    onClick={() => openChart(r.symbol)}
                    className="cursor-pointer border-t border-border/60 hover:bg-secondary/50"
                  >
                    <td className="p-2 text-start text-muted-foreground">{i + 1}</td>
                    <td className="p-2 text-start font-medium">{r.symbol.replace('USDT', '')}</td>
                    <td className="p-2 text-end">{fmtPrice(r.price)}</td>
                    <td className={cn('p-2 text-end font-medium', r.changePct >= 0 ? 'text-green-400' : 'text-red-400')}>
                      {r.changePct >= 0 ? '+' : ''}{r.changePct.toFixed(2)}%
                    </td>
                    <td className="p-2 text-end text-muted-foreground">{fmtCompact(r.volume)}</td>
                    <td className="p-2 text-center">
                      {r.signal === 'buy' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-green-500/15 px-1.5 py-0.5 text-[10px] font-bold text-green-400">
                          <TrendingUp className="h-3 w-3" /> {t('buy', lang)}
                        </span>
                      ) : r.signal === 'sell' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold text-red-400">
                          <TrendingDown className="h-3 w-3" /> {t('sell', lang)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Minus className="h-3 w-3" />
                        </span>
                      )}
                    </td>
                    <td className="p-2 text-end text-muted-foreground">{r.values.join(' / ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
          {rows.map((r) => (
            <button
              key={r.symbol}
              onClick={() => openChart(r.symbol)}
              className="flex aspect-square flex-col items-center justify-center gap-0.5 rounded-lg p-1 transition-transform hover:scale-105"
              style={{ backgroundColor: heatColor(r.changePct) }}
              title={`${r.symbol} ${r.changePct.toFixed(2)}%`}
            >
              <span className="w-full truncate text-center text-[10px] font-bold" dir="ltr">
                {r.symbol.replace('USDT', '')}
              </span>
              <span className="text-[11px] font-bold tabular-nums" dir="ltr">
                {r.changePct >= 0 ? '+' : ''}{r.changePct.toFixed(1)}%
              </span>
              {r.signal !== 'neutral' && (
                <span className={cn('text-[8px] font-bold', r.signal === 'buy' ? 'text-green-300' : 'text-red-300')} dir="ltr">
                  {r.signal === 'buy' ? '▲ BUY' : '▼ SELL'}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* AI market interpretation */}
      <AiDialog
        open={showAiScan}
        title={t('aiScanTitle', lang)}
        lang={lang}
        onClose={() => setShowAiScan(false)}
        run={() =>
          askAI('scan', {
            lang,
            interval,
            rows: rows.slice(0, 20).map((r) => ({
              symbol: r.symbol,
              price: r.price,
              changePct24h: Math.round(r.changePct * 100) / 100,
              quoteVolume: Math.round(r.volume),
              signal: r.signal,
              values: r.values,
            })),
          }).then((r) => {
            if (r.ok && r.content) return r.content
            throw new Error(r.error || 'failed')
          })
        }
      />
    </div>
  )
}

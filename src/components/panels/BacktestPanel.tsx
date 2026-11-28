'use client'

// Backtest report v2 — stats, equity curve, trade list, optimizer, A/B compare,
// commission/slippage/position sizing, weekday/hour breakdown, CSV export
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RunResult, InputDesc, TradeRecord, BacktestSettings } from '@/lib/pine/types'
import { runPineScript } from '@/lib/pine/engine'
import { PINE_TEMPLATES } from '@/lib/pine/examples'
import { useApp } from '@/lib/store/app'
import { t, type Lang } from '@/lib/i18n'
import { fmtPrice } from '@/lib/store/klines'
import { toast } from 'sonner'
import { X, Loader2, SlidersHorizontal, GitCompareArrows, Download, TrendingUp, ChevronDown, ChevronUp, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { askAI } from '@/lib/ai'
import { AiDialog } from '@/components/panels/AiShared'

interface ComboResult {
  params: Record<number, number | boolean | string>
  label: string
  netProfitPct: number
  totalTrades: number
  winRate: number
  maxDrawdownPct: number
  profitFactor: number
  sharpe: number
}

interface StatRow {
  label: string
  count: number
  wins: number
  winRate: number
  sumPct: number
}

const MAX_COMBOS = 240

function defaultSettings(): BacktestSettings {
  return {
    commissionPct: 0.1,
    slippagePct: 0.02,
    positionMode: 'percent',
    positionValue: 100,
    initialCapital: 10000,
  }
}

// candidate values for one numeric input
function candidatesFor(inp: InputDesc): number[] {
  const def = typeof inp.defval === 'number' ? inp.defval : 5
  const min = inp.minval ?? Math.max(1, Math.round(def * 0.25))
  const max = inp.maxval ?? Math.round(def * 3)
  const raw = [0.5, 0.75, 1, 1.5, 2].map((m) => def * m)
  const clamped = raw.map((v) => {
    let x = v
    if (inp.minval !== undefined) x = Math.max(inp.minval, x)
    if (inp.maxval !== undefined) x = Math.min(inp.maxval, x)
    return x
  })
  let vals = clamped.map((v) => (inp.kind === 'int' ? Math.round(v) : Math.round(v * 1000) / 1000))
  vals = vals.filter((v) => v >= min && v <= max)
  if (!vals.includes(def)) vals.push(def)
  vals = [...new Set(vals)].sort((a, b) => a - b)
  if (vals.length < 2) vals = [min, max].map((v) => (inp.kind === 'int' ? Math.round(v) : v))
  return vals
}

function MiniEquityChart({ curves }: { curves: { data: number[]; color: string; label?: string }[] }) {
  const paths = useMemo(() => {
    const all: number[] = []
    for (const c of curves) for (const v of c.data) if (typeof v === 'number' && Number.isFinite(v)) all.push(v)
    if (all.length === 0) return { min: 0, max: 1, lines: [] as string[] }
    const min = Math.min(...all)
    const max = Math.max(...all)
    const range = max - min || 1
    const w = 300
    const h = 80
    const lines = curves.map((c) =>
      c.data
        .map((v, i) => {
          if (typeof v !== 'number' || !Number.isFinite(v)) return null
          const x = (i / (c.data.length - 1 || 1)) * w
          const y = h - ((v - min) / range) * h
          return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        .filter(Boolean)
        .join(' ')
    )
    return { min, max, lines }
  }, [curves])
  if (curves.length === 0) return null
  return (
    <svg viewBox="0 0 300 80" className="h-20 w-full" preserveAspectRatio="none">
      {paths.lines.map((p, i) => (
        <polyline
          key={i}
          points={p}
          fill="none"
          stroke={curves[i].color}
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
          strokeDasharray={i > 0 ? '4 3' : undefined}
        />
      ))}
    </svg>
  )
}

export function BacktestPanel({
  open,
  onOpenChange,
  baseResult,
  code,
  bars,
  symbol,
  interval,
  params,
  lang,
  onApplyParams,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  baseResult: RunResult | null
  code: string
  bars: import('@/lib/pine/types').Bar[]
  symbol: string
  interval: string
  params: Record<number, number | boolean | string>
  lang: Lang
  onApplyParams?: (p: Record<number, number | boolean | string>) => void
}) {
  const setTab = useApp((s) => s.setTab)
  const addIndicator = useApp((s) => s.addIndicator)
  const [settings, setSettings] = useState<BacktestSettings>(defaultSettings())
  const [showSettings, setShowSettings] = useState(true)
  const [showOptimizer, setShowOptimizer] = useState(false)
  const [showAB, setShowAB] = useState(false)
  const [showAiCoach, setShowAiCoach] = useState(false)
  const [showAiOpt, setShowAiOpt] = useState(false)

  // main report computed with settings
  const result = useMemo(() => {
    if (!open || !bars.length) return baseResult
    return runPineScript(code, bars, {
      symbol,
      timeFrame: interval,
      paramOverrides: params,
      backtest: settings,
    })
  }, [open, bars, code, symbol, interval, params, settings, baseResult])

  const s = result?.strategy

  // ---- optimizer ----
  const [optRunning, setOptRunning] = useState(false)
  const [optProgress, setOptProgress] = useState(0)
  const [optResults, setOptResults] = useState<ComboResult[]>([])
  const [rankBy, setRankBy] = useState<'netProfitPct' | 'sharpe' | 'profitFactor' | 'winRate'>('netProfitPct')
  const [previewCombo, setPreviewCombo] = useState<RunResult | null>(null)
  const cancelOptRef = useRef(false)

  const numericInputs = useMemo(
    () => (result?.ok ? result.inputs.filter((i) => i.kind === 'int' || i.kind === 'float') : []),
    [result]
  )

  const stopOptimizer = () => {
    cancelOptRef.current = true
  }

  const runOptimizer = useCallback(() => {
    if (!bars.length || numericInputs.length === 0) return
    const grids = numericInputs.map((inp) => ({ inp, vals: candidatesFor(inp) }))
    let combos: Record<number, number>[] = [{}]
    for (const { inp, vals } of grids) {
      const next: Record<number, number>[] = []
      for (const base of combos) {
        for (const v of vals) next.push({ ...base, [inp.id]: v })
      }
      combos = next
    }
    if (combos.length > MAX_COMBOS) {
      // even sampling across the full product
      const step = combos.length / MAX_COMBOS
      const sampled: Record<number, number>[] = []
      for (let i = 0; i < MAX_COMBOS; i++) sampled.push(combos[Math.floor(i * step)])
      combos = sampled
    }
    toast.info(`${t('optimizer', lang)}: ${combos.length} ${t('combinations', lang)}`)
    cancelOptRef.current = false
    setOptRunning(true)
    setOptProgress(0)
    setOptResults([])

    const results: ComboResult[] = []
    let idx = 0
    const tick = () => {
      if (cancelOptRef.current) {
        setOptRunning(false)
        return
      }
      const BATCH = 8
      const end = Math.min(idx + BATCH, combos.length)
      for (; idx < end; idx++) {
        const combo = combos[idx]
        const r = runPineScript(code, bars, {
          symbol,
          timeFrame: interval,
          paramOverrides: { ...params, ...combo },
          backtest: settings,
        })
        if (!r.ok || !r.strategy) continue
        const st = r.strategy
        results.push({
          params: combo,
          label: numericInputs
            .map((inp) => `${inp.title}=${combo[inp.id]}`)
            .join(' · '),
          netProfitPct: st.netProfitPct,
          totalTrades: st.totalTrades,
          winRate: st.winRate,
          maxDrawdownPct: st.maxDrawdownPct,
          profitFactor: st.profitFactor,
          sharpe: st.sharpe,
        })
      }
      setOptProgress(Math.round((idx / combos.length) * 100))
      if (idx >= combos.length) {
        setOptResults(results)
        setOptRunning(false)
      } else {
        setTimeout(tick, 0)
      }
    }
    setTimeout(tick, 0)
  }, [bars, code, symbol, interval, params, settings, numericInputs, lang])

  const sortedResults = useMemo(() => {
    const arr = [...optResults]
    arr.sort((a, b) => {
      const av = rankBy === 'profitFactor' ? Math.min(a.profitFactor, 99) : (a[rankBy] as number)
      const bv = rankBy === 'profitFactor' ? Math.min(b.profitFactor, 99) : (b[rankBy] as number)
      return bv - av
    })
    return arr
  }, [optResults, rankBy])

  // ---- A/B comparison ----
  const [bKey, setBKey] = useState('')
  const [bResult, setBResult] = useState<RunResult | null>(null)
  const [savedList, setSavedList] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    if (!open) return
    fetch('/api/scripts')
      .then((r) => r.json())
      .then((j) => setSavedList(j.data || []))
      .catch(() => {})
  }, [open])

  const runB = useCallback(
    async (key: string) => {
      setBKey(key)
      if (!key) {
        setBResult(null)
        return
      }
      let codeB = ''
      if (key.startsWith('tpl:')) {
        codeB = PINE_TEMPLATES.find((x) => x.id === key.slice(4))?.code ?? ''
      } else {
        const r = await fetch(`/api/scripts/${key}`).then((x) => x.json()).catch(() => null)
        codeB = r?.data?.code ?? ''
      }
      if (!codeB) return
      setBResult(runPineScript(codeB, bars, { symbol, timeFrame: interval, backtest: settings }))
    },
    [bars, symbol, interval, settings]
  )

  // ---- weekday / hour stats ----
  const weekdayStats: StatRow[] = useMemo(() => {
    const names = lang === 'fa'
      ? ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const buckets: StatRow[] = names.map((label) => ({ label, count: 0, wins: 0, winRate: 0, sumPct: 0 }))
    for (const tr of s?.trades ?? []) {
      const d = new Date(tr.entryTime * 1000)
      const row = buckets[d.getUTCDay()]
      row.count++
      if (tr.pnlQuote > 0) row.wins++
      row.sumPct += tr.pnlPct
    }
    for (const b of buckets) b.winRate = b.count ? (b.wins / b.count) * 100 : 0
    return buckets
  }, [s, lang])

  const hourStats: StatRow[] = useMemo(() => {
    const buckets: StatRow[] = Array.from({ length: 24 }, (_, h) => ({
      label: `${String(h).padStart(2, '0')}`,
      count: 0,
      wins: 0,
      winRate: 0,
      sumPct: 0,
    }))
    for (const tr of s?.trades ?? []) {
      const h = new Date(tr.entryTime * 1000).getUTCHours()
      buckets[h].count++
      if (tr.pnlQuote > 0) buckets[h].wins++
      buckets[h].sumPct += tr.pnlPct
    }
    for (const b of buckets) b.winRate = b.count ? (b.wins / b.count) * 100 : 0
    return buckets
  }, [s])

  const maxHourSum = useMemo(() => Math.max(0.01, ...hourStats.map((h) => Math.abs(h.sumPct))), [hourStats])

  // ---- CSV export ----
  const exportCsv = () => {
    if (!s) return
    const header = 'side,entryTime,entryPrice,exitTime,exitPrice,pnlPct,pnlQuote,qty,reason,barsHeld'
    const lines = s.trades.map((tr: TradeRecord) =>
      [
        tr.side,
        new Date(tr.entryTime * 1000).toISOString(),
        tr.entryPrice.toFixed(8),
        new Date(tr.exitTime * 1000).toISOString(),
        tr.exitPrice.toFixed(8),
        tr.pnlPct.toFixed(4),
        tr.pnlQuote.toFixed(4),
        tr.qty.toFixed(8),
        tr.reason,
        tr.barsHeld,
      ].join(',')
    )
    const csv = header + '\n' + lines.join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `backtest-${symbol}-${interval}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const showTradesOnChart = () => {
    addIndicator(result?.meta.shortTitle || result?.meta.title || 'Strategy', code, { ...params })
    setTab('chart')
    toast.success(lang === 'fa' ? 'معاملات روی چارت نمایش داده شد' : 'Trades shown on the chart')
  }

  if (!open) return null
  const pctColor = (v: number) => (v > 0 ? 'text-green-400' : v < 0 ? 'text-red-400' : 'text-muted-foreground')
  const fmtPct = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" onClick={() => onOpenChange(false)}>
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-card p-4 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold">
            {t('backtestReport', lang)}
            {result?.ok && <span className="ms-2 text-xs font-normal text-muted-foreground" dir="ltr">{result.meta.title}</span>}
          </h3>
          <button onClick={() => onOpenChange(false)} className="rounded-md p-1.5 hover:bg-secondary">
            <X className="h-4 w-4" />
          </button>
        </div>

        {!result?.ok ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            {t('error', lang)}: {result?.error?.message}
          </p>
        ) : !s ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            {lang === 'fa' ? 'این اسکریپت استراتژی نیست' : 'This script is not a strategy'}
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {/* action bar */}
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setShowSettings((v) => !v)}
                className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t('backtestSettings', lang)}
                {showSettings ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
              <button
                onClick={() => setShowOptimizer((v) => !v)}
                className="flex h-8 items-center gap-1.5 rounded-md bg-purple-600 px-2.5 text-xs font-medium text-white"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t('optimizer', lang)}
              </button>
              <button
                onClick={() => setShowAB((v) => !v)}
                className="flex h-8 items-center gap-1.5 rounded-md bg-teal-600 px-2.5 text-xs font-medium text-white"
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                {t('abCompare', lang)}
              </button>
              <button
                onClick={() => setShowAiCoach(true)}
                className="flex h-8 items-center gap-1.5 rounded-md bg-violet-600 px-2.5 text-xs font-medium text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t('aiQuickCoach', lang)}
              </button>
              <button
                onClick={showTradesOnChart}
                className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium"
              >
                <TrendingUp className="h-3.5 w-3.5" />
                {t('showOnChart', lang)}
              </button>
              <button
                onClick={exportCsv}
                className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                {t('exportCsv', lang)}
              </button>
            </div>

            {/* settings */}
            {showSettings && (
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-secondary/40 p-3 sm:grid-cols-5">
                <SettingField label={t('initialCapital', lang)}>
                  <input
                    type="number"
                    value={settings.initialCapital}
                    onChange={(e) => setSettings({ ...settings, initialCapital: Number(e.target.value) || 10000 })}
                    className="w-full bg-transparent text-xs tabular-nums outline-none"
                    dir="ltr"
                  />
                </SettingField>
                <SettingField label={t('commission', lang)}>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.commissionPct}
                    onChange={(e) => setSettings({ ...settings, commissionPct: Number(e.target.value) || 0 })}
                    className="w-full bg-transparent text-xs tabular-nums outline-none"
                    dir="ltr"
                  />
                </SettingField>
                <SettingField label={t('slippage', lang)}>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.slippagePct}
                    onChange={(e) => setSettings({ ...settings, slippagePct: Number(e.target.value) || 0 })}
                    className="w-full bg-transparent text-xs tabular-nums outline-none"
                    dir="ltr"
                  />
                </SettingField>
                <SettingField label={t('positionSizing', lang)}>
                  <select
                    value={settings.positionMode}
                    onChange={(e) => setSettings({ ...settings, positionMode: e.target.value as BacktestSettings['positionMode'] })}
                    className="w-full bg-transparent text-[11px] outline-none"
                    dir="ltr"
                  >
                    <option value="percent" className="bg-card">{t('percentOfEquity', lang)}</option>
                    <option value="fixed" className="bg-card">{t('fixedUsd', lang)}</option>
                    <option value="risk" className="bg-card">{t('riskPercent', lang)}</option>
                  </select>
                </SettingField>
                <SettingField label={t('positionSizing', lang) + ' $/%'}>
                  <input
                    type="number"
                    value={settings.positionValue}
                    onChange={(e) => setSettings({ ...settings, positionValue: Number(e.target.value) || 100 })}
                    className="w-full bg-transparent text-xs tabular-nums outline-none"
                    dir="ltr"
                  />
                </SettingField>
              </div>
            )}

            {/* headline stats */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat
                label={t('netProfit', lang)}
                value={fmtPct(s.netProfitPct)}
                color={pctColor(s.netProfitPct)}
                sub={`$${s.netProfit.toFixed(0)}`}
                lang={lang}
              />
              <Stat
                label={t('winRate', lang)}
                value={`${s.winRate.toFixed(0)}%`}
                color={s.winRate >= 50 ? 'text-green-400' : 'text-yellow-400'}
                sub={`${s.wins}W / ${s.losses}L`}
                lang={lang}
              />
              <Stat
                label={t('totalTrades', lang)}
                value={String(s.totalTrades)}
                sub={`${s.longTrades}L / ${s.shortTrades}S`}
                lang={lang}
              />
              <Stat
                label={t('profitFactor', lang)}
                value={Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : '∞'}
                color={s.profitFactor >= 1 ? 'text-green-400' : 'text-red-400'}
                lang={lang}
              />
              <Stat label={t('maxDrawdown', lang)} value={`-${s.maxDrawdownPct.toFixed(1)}%`} color="text-red-400" lang={lang} />
              <Stat label={t('sharpe', lang)} value={s.sharpe.toFixed(2)} color={s.sharpe >= 1 ? 'text-green-400' : 'text-muted-foreground'} lang={lang} />
              <Stat label={t('buyHold', lang)} value={fmtPct(s.buyHoldPct)} color={pctColor(s.buyHoldPct)} lang={lang} />
              <Stat
                label={t('exposure', lang)}
                value={`${s.exposurePct.toFixed(0)}%`}
                sub={`${t('commissionPaid', lang)}: $${s.commissionPaid.toFixed(1)}`}
                lang={lang}
              />
              <Stat label={t('avgTrade', lang)} value={fmtPct(s.avgTradePct)} color={pctColor(s.avgTradePct)} lang={lang} />
              <Stat label={t('bestTrade', lang)} value={fmtPct(s.bestTradePct)} color={pctColor(s.bestTradePct)} lang={lang} />
              <Stat label={t('worstTrade', lang)} value={fmtPct(s.worstTradePct)} color={pctColor(s.worstTradePct)} lang={lang} />
            </div>

            {/* equity curve */}
            <div className="rounded-lg bg-secondary/40 p-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">{t('equityCurve', lang)}</span>
                <span className="text-[11px] tabular-nums" dir="ltr">
                  ${s.initialCapital.toFixed(0)} → <span className={pctColor(s.netProfitPct)}>${s.finalEquity.toFixed(0)}</span>
                </span>
              </div>
              <MiniEquityChart curves={[{ data: s.equityCurve, color: s.netProfitPct >= 0 ? '#26a69a' : '#f23645' }]} />
            </div>

            {s.openPosition && (
              <div className="flex items-center justify-between rounded-lg bg-orange-500/10 px-3 py-2 text-xs">
                <span className="font-medium">
                  {t('openPos', lang)}: {s.openPosition.side === 'long' ? t('long', lang) : t('short', lang)}
                </span>
                <span dir="ltr" className={cn('tabular-nums', pctColor(s.openPosition.unrealizedPct))}>
                  @ {fmtPrice(s.openPosition.entryPrice)} ({fmtPct(s.openPosition.unrealizedPct)})
                </span>
              </div>
            )}

            {/* optimizer */}
            {showOptimizer && (
              <div className="rounded-lg border border-purple-500/30 bg-purple-500/5 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={optRunning ? stopOptimizer : runOptimizer}
                    disabled={numericInputs.length === 0}
                    className="flex h-8 items-center gap-1.5 rounded-md bg-purple-600 px-3 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {optRunning ? (
                      <>
                        <X className="h-3.5 w-3.5" /> {optProgress}%
                      </>
                    ) : (
                      <>{t('runOptimizer', lang)}</>
                    )}
                  </button>
                  <select
                    value={rankBy}
                    onChange={(e) => setRankBy(e.target.value as typeof rankBy)}
                    className="h-8 rounded-md bg-secondary px-2 text-xs outline-none"
                    dir="ltr"
                  >
                    <option value="netProfitPct" className="bg-card">{t('netProfit', lang)}</option>
                    <option value="sharpe" className="bg-card">{t('sharpe', lang)}</option>
                    <option value="profitFactor" className="bg-card">{t('profitFactor', lang)}</option>
                    <option value="winRate" className="bg-card">{t('winRate', lang)}</option>
                  </select>
                  {numericInputs.length > 0 && (
                    <span className="text-[10px] text-muted-foreground" dir="ltr">
                      {numericInputs.map((i) => `${i.title}[${candidatesFor(i).length}]`).join(' × ')}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[10px] text-muted-foreground">{t('optimizerHint', lang)}</p>
                {numericInputs.length === 0 && (
                  <p className="mt-1.5 text-[10px] text-yellow-500">
                    {lang === 'fa' ? 'این استراتژی input عددی ندارد' : 'This strategy has no numeric inputs'}
                  </p>
                )}
                {sortedResults.length > 0 && (
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-border">
                    <table className="w-full text-[10px] tabular-nums" dir="ltr">
                      <thead className="sticky top-0 bg-secondary text-muted-foreground">
                        <tr>
                          <th className="p-1.5 text-start font-medium">Net %</th>
                          <th className="p-1.5 text-end font-medium">PF</th>
                          <th className="p-1.5 text-end font-medium">WR</th>
                          <th className="p-1.5 text-end font-medium">DD</th>
                          <th className="p-1.5 text-end font-medium">Trades</th>
                          <th className="p-1.5 text-start font-medium">Params</th>
                          <th className="p-1.5" />
                        </tr>
                      </thead>
                      <tbody>
                        {sortedResults.slice(0, 60).map((r, i) => (
                          <tr
                            key={i}
                            onClick={() => setPreviewCombo(runPineScript(code, bars, {
                              symbol,
                              timeFrame: interval,
                              paramOverrides: { ...params, ...r.params },
                              backtest: settings,
                            }))}
                            className="cursor-pointer border-t border-border/60 hover:bg-secondary/50"
                          >
                            <td className={cn('p-1.5 text-start font-bold', pctColor(r.netProfitPct))}>
                              {fmtPct(r.netProfitPct)}
                            </td>
                            <td className="p-1.5 text-end">{Number.isFinite(r.profitFactor) ? r.profitFactor.toFixed(2) : '∞'}</td>
                            <td className="p-1.5 text-end">{r.winRate.toFixed(0)}%</td>
                            <td className="p-1.5 text-end text-red-400">-{r.maxDrawdownPct.toFixed(1)}%</td>
                            <td className="p-1.5 text-end">{r.totalTrades}</td>
                            <td className="max-w-40 truncate p-1.5 text-start text-muted-foreground">{r.label}</td>
                            <td className="p-1.5 text-center">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onApplyParams?.(r.params)
                                  toast.success(t('applyParams', lang) + ' ✓')
                                }}
                                className="rounded bg-purple-600 px-2 py-0.5 text-[10px] font-bold text-white"
                              >
                                {t('applyParams', lang)}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {previewCombo?.ok && previewCombo.strategy && (
                  <div className="mt-2 rounded-lg bg-secondary/40 p-2">
                    <p className="mb-1 text-[10px] font-bold text-purple-400">{t('previewCombo', lang) ?? 'Preview'}</p>
                    <div className="flex flex-wrap gap-3 text-[11px] tabular-nums" dir="ltr">
                      <span className={pctColor(previewCombo.strategy.netProfitPct)}>
                        Net: {fmtPct(previewCombo.strategy.netProfitPct)}
                      </span>
                      <span>PF: {Number.isFinite(previewCombo.strategy.profitFactor) ? previewCombo.strategy.profitFactor.toFixed(2) : '∞'}</span>
                      <span>WR: {previewCombo.strategy.winRate.toFixed(0)}%</span>
                      <span>DD: -{previewCombo.strategy.maxDrawdownPct.toFixed(1)}%</span>
                    </div>
                    <MiniEquityChart
                      curves={[{ data: previewCombo.strategy.equityCurve, color: '#a855f7' }]}
                    />
                  </div>
                )}
                {/* AI optimizer coach — always visible once results exist (never unmounts while dialog is open) */}
                {sortedResults.length > 0 && (
                  <button
                    onClick={() => setShowAiOpt(true)}
                    className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-600/90"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t('aiOptBtn', lang)}
                  </button>
                )}
              </div>
            )}

            {/* A/B compare */}
            {showAB && (
              <div className="rounded-lg border border-teal-500/30 bg-teal-500/5 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bKey}
                    onChange={(e) => runB(e.target.value)}
                    className="h-8 max-w-52 rounded-md bg-secondary px-2 text-xs outline-none"
                    dir="ltr"
                  >
                    <option value="" className="bg-card">{t('strategyB', lang)}…</option>
                    {savedList.map((sc) => (
                      <option key={sc.id} value={sc.id} className="bg-card">★ {sc.name}</option>
                    ))}
                    {PINE_TEMPLATES.filter((tp) => tp.kind === 'strategy').map((tp) => (
                      <option key={`tpl:${tp.id}`} value={`tpl:${tp.id}`} className="bg-card">{tp.name}</option>
                    ))}
                  </select>
                  {bResult?.ok && bResult.strategy && s && (
                    <span className="text-[10px] text-muted-foreground" dir="ltr">
                      A: {result.meta.shortTitle} · B: {bResult.meta.shortTitle}
                    </span>
                  )}
                </div>
                {bResult?.ok && bResult.strategy && s && (
                  <div className="mt-2">
                    <MiniEquityChart
                      curves={[
                        { data: s.equityCurve, color: '#26a69a', label: 'A' },
                        { data: bResult.strategy.equityCurve, color: '#a855f7', label: 'B' },
                      ]}
                    />
                    <table className="mt-2 w-full text-[11px] tabular-nums" dir="ltr">
                      <thead className="text-muted-foreground">
                        <tr>
                          <th className="p-1 text-start" />
                          <th className="p-1 text-end text-teal-400">A — {result.meta.shortTitle}</th>
                          <th className="p-1 text-end text-purple-400">B — {bResult.meta.shortTitle}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            [t('netProfit', lang), fmtPct(s.netProfitPct), fmtPct(bResult.strategy.netProfitPct)],
                            [t('winRate', lang), `${s.winRate.toFixed(0)}%`, `${bResult.strategy.winRate.toFixed(0)}%`],
                            [t('profitFactor', lang), Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : '∞', Number.isFinite(bResult.strategy.profitFactor) ? bResult.strategy.profitFactor.toFixed(2) : '∞'],
                            [t('maxDrawdown', lang), `-${s.maxDrawdownPct.toFixed(1)}%`, `-${bResult.strategy.maxDrawdownPct.toFixed(1)}%`],
                            [t('totalTrades', lang), String(s.totalTrades), String(bResult.strategy.totalTrades)],
                            [t('sharpe', lang), s.sharpe.toFixed(2), bResult.strategy.sharpe.toFixed(2)],
                          ] as [string, string, string][]
                        ).map(([label, a, b]) => (
                          <tr key={label} className="border-t border-border/50">
                            <td className="p-1 text-start text-muted-foreground">{label}</td>
                            <td className="p-1 text-end">{a}</td>
                            <td className="p-1 text-end">{b}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* weekday + hour stats */}
            {s.trades.length >= 3 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">{t('weekdayStats', lang)}</p>
                  <div className="flex flex-col gap-1">
                    {weekdayStats
                      .filter((w) => w.count > 0)
                      .map((w) => (
                        <div key={w.label} className="flex items-center gap-2 text-[10px]" dir="ltr">
                          <span className="w-8 text-muted-foreground">{w.label}</span>
                          <div className="h-2 flex-1 rounded-full bg-secondary">
                            <div
                              className={cn('h-2 rounded-full', w.sumPct >= 0 ? 'bg-green-500' : 'bg-red-500')}
                              style={{ width: `${Math.min(100, Math.abs(w.sumPct) * 2)}%` }}
                            />
                          </div>
                          <span className={cn('w-14 text-end tabular-nums', pctColor(w.sumPct))}>{fmtPct(w.sumPct)}</span>
                          <span className="w-16 text-end text-muted-foreground tabular-nums">
                            {w.count} · {w.winRate.toFixed(0)}%
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
                <div className="rounded-lg bg-secondary/40 p-2.5">
                  <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">{t('hourStats', lang)} (UTC)</p>
                  <div className="flex h-20 items-end gap-[2px]">
                    {hourStats.map((h) => (
                      <div
                        key={h.label}
                        className="group relative flex-1"
                        title={`${h.label}:00 — ${h.count} ${t('trades', lang)}, ${fmtPct(h.sumPct)}`}
                      >
                        <div
                          className={cn('w-full rounded-t-sm', h.sumPct >= 0 ? 'bg-green-500/70' : 'bg-red-500/70')}
                          style={{ height: `${Math.max(2, (Math.abs(h.sumPct) / maxHourSum) * 76)}px` }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-0.5 flex justify-between text-[8px] text-muted-foreground" dir="ltr">
                    <span>00</span><span>06</span><span>12</span><span>18</span><span>23</span>
                  </div>
                </div>
              </div>
            )}

            {/* trades */}
            {s.trades.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">{t('noTradesYet', lang)}</p>
            ) : (
              <div>
                <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                  {t('tradesList', lang)} ({s.trades.length})
                </p>
                <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
                  <table className="w-full text-[10px] tabular-nums" dir="ltr">
                    <thead className="sticky top-0 bg-secondary text-muted-foreground">
                      <tr>
                        <th className="p-1.5 text-start font-medium">#</th>
                        <th className="p-1.5 text-start font-medium">{t('side', lang)}</th>
                        <th className="p-1.5 text-end font-medium">{t('entry', lang)}</th>
                        <th className="p-1.5 text-end font-medium">{t('exit', lang)}</th>
                        <th className="p-1.5 text-end font-medium">{t('pnl', lang)}</th>
                        <th className="p-1.5 text-end font-medium">Reason</th>
                        <th className="p-1.5 text-end font-medium">Bars</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.trades.map((tr, i) => (
                        <tr key={i} className="border-t border-border/60">
                          <td className="p-1.5 text-start text-muted-foreground">{i + 1}</td>
                          <td className="p-1.5 text-start">
                            <span className={tr.side === 'long' ? 'text-green-400' : 'text-red-400'}>
                              {tr.side === 'long' ? '▲' : '▼'}
                            </span>
                          </td>
                          <td className="p-1.5 text-end">{fmtPrice(tr.entryPrice)}</td>
                          <td className="p-1.5 text-end">{fmtPrice(tr.exitPrice)}</td>
                          <td className={cn('p-1.5 text-end font-medium', pctColor(tr.pnlPct))}>{fmtPct(tr.pnlPct)}</td>
                          <td className="p-1.5 text-end text-muted-foreground">{tr.reason}</td>
                          <td className="p-1.5 text-end text-muted-foreground">{tr.barsHeld}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* AI optimizer coach — interprets grid-search results */}
      <AiDialog
        open={showAiOpt}
        title={t('aiOptTitle', lang)}
        lang={lang}
        onClose={() => setShowAiOpt(false)}
        run={() => {
          if (sortedResults.length === 0) return Promise.reject(new Error('no results'))
          const pack = (r: ComboResult) => ({
            params: r.label,
            netProfitPct: Math.round(r.netProfitPct * 100) / 100,
            profitFactor: Number.isFinite(r.profitFactor) ? Math.round(r.profitFactor * 100) / 100 : 99,
            winRatePct: Math.round(r.winRate * 10) / 10,
            maxDrawdownPct: Math.round(r.maxDrawdownPct * 100) / 100,
            totalTrades: r.totalTrades,
            sharpe: Math.round(r.sharpe * 100) / 100,
          })
          return askAI('optcoach', {
            lang,
            symbol,
            interval,
            commissionPct: settings.commissionPct,
            rankBy,
            rows: sortedResults.slice(0, 15).map(pack),
            selected: previewCombo?.ok && previewCombo.strategy
              ? {
                  netProfitPct: Math.round(previewCombo.strategy.netProfitPct * 100) / 100,
                  profitFactor: Number.isFinite(previewCombo.strategy.profitFactor)
                    ? Math.round(previewCombo.strategy.profitFactor * 100) / 100
                    : 99,
                  winRatePct: Math.round(previewCombo.strategy.winRate * 10) / 10,
                  maxDrawdownPct: Math.round(previewCombo.strategy.maxDrawdownPct * 100) / 100,
                  totalTrades: previewCombo.strategy.totalTrades,
                }
              : undefined,
          }).then((r) => {
            if (r.ok && r.content) return r.content
            throw new Error(r.error || 'failed')
          })
        }}
      />

      {/* AI strategy coach */}
      <AiDialog
        open={showAiCoach}
        title={t('aiCoachTitle', lang)}
        lang={lang}
        onClose={() => setShowAiCoach(false)}
        run={() => {
          if (!result?.ok || !s) return Promise.reject(new Error('no stats'))
          return askAI('coach', {
            lang,
            code,
            symbol,
            interval,
            commissionPct: settings.commissionPct,
            slippagePct: settings.slippagePct,
            positionMode: settings.positionMode,
            positionValue: settings.positionValue,
            stats: {
              netProfitPct: Math.round(s.netProfitPct * 100) / 100,
              netProfitUsd: Math.round(s.netProfit),
              winRatePct: Math.round(s.winRate * 10) / 10,
              totalTrades: s.totalTrades,
              wins: s.wins,
              losses: s.losses,
              maxDrawdownPct: Math.round(s.maxDrawdownPct * 100) / 100,
              sharpe: Math.round(s.sharpe * 100) / 100,
              profitFactor: Number.isFinite(s.profitFactor) ? Math.round(s.profitFactor * 100) / 100 : 99,
              avgTradePct: Math.round(s.avgTradePct * 100) / 100,
              bestTradePct: Math.round(s.bestTradePct * 100) / 100,
              worstTradePct: Math.round(s.worstTradePct * 100) / 100,
              longTrades: s.longTrades,
              shortTrades: s.shortTrades,
              buyHoldPct: Math.round(s.buyHoldPct * 100) / 100,
              exposurePct: Math.round(s.exposurePct * 10) / 10,
              commissionPaidUsd: Math.round(s.commissionPaid * 10) / 10,
            },
          }).then((r) => {
            if (r.ok && r.content) return r.content
            throw new Error(r.error || 'failed')
          })
        }}
      />
    </div>
  )
}

function Stat({
  label,
  value,
  sub,
  color,
  lang,
}: {
  label: string
  value: string
  sub?: string
  color?: string
  lang: Lang
}) {
  void lang
  return (
    <div className="rounded-lg bg-secondary/40 p-2.5">
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className={cn('mt-0.5 text-sm font-bold tabular-nums', color)} dir="ltr">
        {value}
      </p>
      {sub && <p className="text-[10px] text-muted-foreground" dir="ltr">{sub}</p>}
    </div>
  )
}

function SettingField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 rounded-md bg-card px-2.5 py-2">
      <span className="text-[10px] text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

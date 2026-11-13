'use client'

// Backtest report panel — stats, equity curve, trade list
import { useMemo } from 'react'
import type { RunResult } from '@/lib/pine/types'
import { t, type Lang } from '@/lib/i18n'
import { fmtPrice } from '@/lib/store/klines'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

function MiniEquityChart({ curve }: { curve: number[] }) {
  const path = useMemo(() => {
    if (!curve.length) return ''
    const valid = curve.map((v) => (typeof v === 'number' && !Number.isNaN(v) ? v : null))
    const min = Math.min(...valid.filter((v) => v !== null) as number[])
    const max = Math.max(...valid.filter((v) => v !== null) as number[])
    const range = max - min || 1
    const w = 300
    const h = 80
    const points = valid
      .map((v, i) => {
        if (v === null) return null
        const x = (i / (valid.length - 1 || 1)) * w
        const y = h - ((v - min) / range) * h
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .filter(Boolean)
      .join(' ')
    return points
  }, [curve])

  if (!curve.length) return null
  const first = curve[0] ?? 0
  const last = curve[curve.length - 1] ?? 0
  const up = last >= first

  return (
    <svg viewBox="0 0 300 80" className="h-20 w-full" preserveAspectRatio="none">
      <polyline
        points={path}
        fill="none"
        stroke={up ? '#26a69a' : '#f23645'}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function BacktestPanel({
  open,
  onOpenChange,
  result,
  lang,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  result: RunResult | null
  lang: Lang
}) {
  if (!open) return null
  const s = result?.strategy
  const pctColor = (v: number) => (v > 0 ? 'text-green-400' : v < 0 ? 'text-red-400' : 'text-muted-foreground')
  const fmtPct = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" onClick={() => onOpenChange(false)}>
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-card p-4 sm:rounded-2xl"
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
        ) : s.totalTrades === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">{t('noTradesYet', lang)}</p>
        ) : (
          <div className="flex flex-col gap-4">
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
                sub={`${s.longTrades}${lang === 'fa' ? 'خرید' : 'L'} / ${s.shortTrades}${lang === 'fa' ? 'فروش' : 'S'}`}
                lang={lang}
              />
              <Stat
                label={t('profitFactor', lang)}
                value={Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : '∞'}
                color={s.profitFactor >= 1 ? 'text-green-400' : 'text-red-400'}
                lang={lang}
              />
              <Stat label={t('maxDrawdown', lang)} value={`-${s.maxDrawdownPct.toFixed(1)}%`} color="text-red-400" lang={lang} />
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
              <MiniEquityChart curve={s.equityCurve} />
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

            {/* trades */}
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
                        <td className="p-1.5 text-end text-muted-foreground">{tr.barsHeld}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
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

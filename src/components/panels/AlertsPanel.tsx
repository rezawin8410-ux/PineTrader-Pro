'use client'

// Alerts panel — create, monitor, trigger history
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { useKlines, fmtPrice } from '@/lib/store/klines'
import { runPineScript } from '@/lib/pine/engine'
import type { Bar } from '@/lib/pine/types'
import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Bell, BellRing, Plus, Trash2, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'

interface AlertEvent {
  id: string
  price: number
  message: string
  delivered?: string | null
  createdAt: string
}

interface AlertRow {
  id: string
  symbol: string
  interval: string
  kind: 'price_above' | 'price_below' | 'script_condition' | 'ma_cross'
  threshold: number | null
  scriptId: string | null
  conditionTitle: string | null
  message: string | null
  enabled: boolean
  status: string
  triggeredCount: number
  lastTriggeredAt: string | null
  logic: string
  priceCond: 'above' | 'below' | null
  priceValue: number | null
  notifyTelegram: boolean
  notifyWebhook: boolean
  events: AlertEvent[]
}

type AlertKind = 'price_above' | 'price_below' | 'script_condition' | 'ma_cross'

// condition evaluation on latest bars
function evalCondition(alert: AlertRow, bars: Bar[]): boolean {
  if (bars.length < 30) return false
  const last = bars[bars.length - 1]
  const prev = bars[bars.length - 2]
  switch (alert.kind) {
    case 'price_above':
      return alert.threshold !== null && last.close > alert.threshold
    case 'price_below':
      return alert.threshold !== null && last.close < alert.threshold
    case 'ma_cross': {
      try {
        const cfg = JSON.parse(alert.message || '{}') as {
          fast?: number
          slow?: number
          type?: string
          dir?: string
        }
        const fast = cfg.fast ?? 9
        const slow = cfg.slow ?? 21
        const type = cfg.type?.toLowerCase() || 'ema'
        const res = runPineScript(
          `//@version=5\nindicator("X")\nf = ta.${type}(close, ${fast})\ns = ta.${type}(close, ${slow})\nc = ta.crossover(f, s)\nu = ta.crossunder(f, s)\nplot(c ? 1 : 0, "C")\nplot(u ? 1 : 0, "U")`,
          bars
        )
        if (!res.ok) return false
        const cSeries = res.plots[0]?.data
        const uSeries = res.plots[1]?.data
        const lastC = cSeries?.[cSeries.length - 1]
        const lastU = uSeries?.[uSeries.length - 1]
        return cfg.dir === 'under' ? lastU === 1 : lastC === 1
      } catch {
        return false
      }
    }
    case 'script_condition': {
      if (!alert.scriptId) return false
      // handled asynchronously elsewhere (needs script code fetch) — cache-based
      return false
    }
    default:
      return false
  }
}

export function AlertsPanel() {
  const lang = useApp((s) => s.lang)
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const indicators = useApp((s) => s.indicators)

  const [alerts, setAlerts] = useState<AlertRow[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  // create form state
  const [kind, setKind] = useState<AlertKind>('price_above')
  const [threshold, setThreshold] = useState('')
  const [alertSymbol, setAlertSymbol] = useState(symbol)
  const [alertInterval, setAlertInterval] = useState(interval)
  const [scriptId, setScriptId] = useState('')
  const [selectedCode, setSelectedCode] = useState('')
  const [conditionTitle, setConditionTitle] = useState('')
  const [maFast, setMaFast] = useState(9)
  const [maSlow, setMaSlow] = useState(21)
  const [maType, setMaType] = useState('EMA')
  const [maDir, setMaDir] = useState<'over' | 'under'>('over')
  // compound condition + delivery
  const [priceCond, setPriceCond] = useState<'none' | 'above' | 'below'>('none')
  const [priceValue, setPriceValue] = useState('')
  const [logic, setLogic] = useState<'any' | 'all'>('all')
  const [notifyTelegram, setNotifyTelegram] = useState(false)
  const [notifyWebhook, setNotifyWebhook] = useState(false)

  const firingRef = useRef<Set<string>>(new Set())
  const { bars } = useKlines(alertSymbol, alertInterval, 60, false)

  const refresh = useCallback(() => {
    fetch('/api/alerts')
      .then((r) => r.json())
      .then((j) => {
        setAlerts(j.data || [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, 20000)
    return () => clearInterval(id)
  }, [refresh])

  const notify = useCallback(
    (message: string, body: string) => {
      toast.success(message, { description: body, duration: 8000 })
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(message, { body })
      }
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([200, 100, 200])
    },
    []
  )

  const fire = useCallback(
    async (alert: AlertRow, price: number) => {
      if (firingRef.current.has(alert.id)) return
      firingRef.current.add(alert.id)
      try {
        await fetch(`/api/alerts/${alert.id}/events`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ price, message: alert.message || alert.conditionTitle || alert.kind }),
        })
        notify(
          `🔔 ${t('alertFired', lang)} — ${alert.symbol}`,
          `${alert.message || alert.conditionTitle || alert.kind} @ ${fmtPrice(price)}`,
        )
        refresh()
      } finally {
        setTimeout(() => firingRef.current.delete(alert.id), 60000)
      }
    },
    [lang, notify, refresh]
  )

  const checkAlerts = useCallback(async () => {
    const list = await fetch('/api/alerts').then((r) => r.json()).catch(() => ({ data: [] }))
    const rows: AlertRow[] = list.data || []
    const priceCondTrue = (a: AlertRow, price: number): boolean | null => {
      if (!a.priceCond || a.priceValue === null) return null
      return a.priceCond === 'above' ? price > a.priceValue : price < a.priceValue
    }
    const combine = (a: AlertRow, main: boolean, price: number): boolean => {
      const pc = priceCondTrue(a, price)
      if (pc === null) return main
      return a.logic === 'all' ? main && pc : main || pc
    }
    for (const a of rows) {
      if (!a.enabled) continue
      try {
        if (a.kind === 'script_condition') {
          // evaluate script alertcondition on latest bars
          if (!a.scriptId) continue
          const scriptRes = await fetch(`/api/scripts/${a.scriptId}`).then((r) => r.json()).catch(() => null)
          const code = scriptRes?.data?.code
          if (!code) continue
          const kl = await fetch(`/api/binance/klines?symbol=${a.symbol}&interval=${a.interval}&limit=300`)
            .then((r) => r.json())
            .catch(() => null)
          if (!kl?.data) continue
          const bars: Bar[] = kl.data.map((r: (string | number)[]) => ({
            time: Math.floor(Number(r[0]) / 1000),
            open: parseFloat(String(r[1])),
            high: parseFloat(String(r[2])),
            low: parseFloat(String(r[3])),
            close: parseFloat(String(r[4])),
            volume: parseFloat(String(r[5])),
          }))
          const res = runPineScript(code, bars, { symbol: a.symbol, timeFrame: a.interval })
          if (!res.ok) continue
          const cond = res.alertConditions.find((c) => c.title === a.conditionTitle)
          if (cond && cond.data[cond.data.length - 1] === true) {
            const price = bars[bars.length - 1].close
            const wasPrev = cond.data[cond.data.length - 2] === true
            const combined = combine(a, !wasPrev, price)
            if (combined) await fire(a, price)
          }
        } else if (a.kind === 'ma_cross') {
          const kl = await fetch(`/api/binance/klines?symbol=${a.symbol}&interval=${a.interval}&limit=300`)
            .then((r) => r.json())
            .catch(() => null)
          if (!kl?.data) continue
          const bars: Bar[] = kl.data.map((r: (string | number)[]) => ({
            time: Math.floor(Number(r[0]) / 1000),
            open: parseFloat(String(r[1])),
            high: parseFloat(String(r[2])),
            low: parseFloat(String(r[3])),
            close: parseFloat(String(r[4])),
            volume: parseFloat(String(r[5])),
          }))
          const cfg = JSON.parse(a.message || '{}') as { prev?: boolean }
          const price = bars[bars.length - 1].close
          const isTrue = evalCondition(a, bars)
          const combined = combine(a, isTrue && !cfg.prev, price)
          if (combined) {
            await fire(a, price)
          }
          // store edge state
          await fetch(`/api/alerts/${a.id}`, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: JSON.stringify({ ...cfg, prev: isTrue }) }),
          }).catch(() => {})
        } else {
          // price alerts — use current chart bars if same symbol/interval, else fetch
          let price = 0
          if (a.symbol === symbol && a.interval === interval && bars.length > 0) {
            price = bars[bars.length - 1].close
          } else {
            const kl = await fetch(`/api/binance/klines?symbol=${a.symbol}&interval=${a.interval}&limit=2`)
              .then((r) => r.json())
              .catch(() => null)
            if (!kl?.data?.length) continue
            price = parseFloat(String(kl.data[kl.data.length - 1][4]))
          }
          const isTrue =
            a.kind === 'price_above'
              ? a.threshold !== null && price > a.threshold
              : a.threshold !== null && price < a.threshold
          if (combine(a, isTrue, price)) {
            await fire(a, price)
            await fetch(`/api/alerts/${a.id}`, {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ enabled: false }),
            }).catch(() => {})
          }
        }
      } catch {
        // ignore individual failures
      }
    }
  }, [symbol, interval, bars, fire])

  useEffect(() => {
    const id = setInterval(checkAlerts, 10000)
    return () => clearInterval(id)
  }, [checkAlerts])

  const createAlert = async () => {
    const body: Record<string, unknown> = {
      symbol: alertSymbol,
      interval: alertInterval,
      kind,
    }
    if (kind === 'price_above' || kind === 'price_below') {
      const v = parseFloat(threshold)
      if (Number.isNaN(v)) {
        toast.error(t('threshold', lang))
        return
      }
      body.threshold = v
    }
    if (kind === 'script_condition') {
      if (!conditionTitle || !selectedCode) {
        toast.error(lang === 'fa' ? 'اسکریپت و شرط را انتخاب کنید' : 'Select script and condition')
        return
      }
      // persist the script code so the alert checker can evaluate it later
      let sid = scriptId
      if (!sid) {
        const saveRes = await fetch('/api/scripts', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name: `Alert Script — ${conditionTitle}`,
            code: selectedCode,
            type: 'indicator',
          }),
        })
        const sj = await saveRes.json()
        sid = sj.data?.id ?? ''
      }
      body.scriptId = sid
      body.conditionTitle = conditionTitle
    }
    if (kind === 'ma_cross') {
      body.message = JSON.stringify({ fast: maFast, slow: maSlow, type: maType, dir: maDir })
    }
    // compound price condition
    if (kind === 'script_condition' || kind === 'ma_cross') {
      if (priceCond !== 'none') {
        const v = parseFloat(priceValue)
        if (Number.isNaN(v)) {
          toast.error(t('threshold', lang))
          return
        }
        body.priceCond = priceCond
        body.priceValue = v
        body.logic = logic
      }
    }
    body.notifyTelegram = notifyTelegram
    body.notifyWebhook = notifyWebhook
    await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    setCreating(false)
    setThreshold('')
    setPriceCond('none')
    setPriceValue('')
    refresh()
    toast.success(t('createAlert', lang))
  }

  const toggleAlert = async (a: AlertRow) => {
    await fetch(`/api/alerts/${a.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: !a.enabled }),
    })
    refresh()
  }

  const toggleChannel = async (a: AlertRow, channel: 'notifyTelegram' | 'notifyWebhook') => {
    await fetch(`/api/alerts/${a.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ [channel]: !a[channel] }),
    })
    refresh()
  }

  const deleteAlert = async (a: AlertRow) => {
    await fetch(`/api/alerts/${a.id}`, { method: 'DELETE' })
    refresh()
  }

  const kindLabel = (k: AlertRow['kind']) => {
    switch (k) {
      case 'price_above':
        return t('priceAbove', lang)
      case 'price_below':
        return t('priceBelow', lang)
      case 'script_condition':
        return t('scriptCondition', lang)
      case 'ma_cross':
        return t('maCross', lang)
    }
  }

  // collect alertconditions from active indicators for script_condition creation
  const availableConditions: { uid: string; title: string; code: string }[] = []
  for (const ind of indicators) {
    if (ind.result?.ok) {
      for (const c of ind.result.alertConditions) {
        availableConditions.push({ uid: ind.uid, title: c.title, code: ind.code })
      }
    }
  }

  return (
    <div className="flex h-full flex-col gap-2 overflow-y-auto p-2">
      <div className="flex items-center justify-between">
        <p className="text-[11px] text-muted-foreground">{t('checkingAlerts', lang)}</p>
        <button
          onClick={() => setCreating((v) => !v)}
          className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-white hover:bg-primary/90"
        >
          <Plus className="h-3.5 w-3.5" />
          {t('createAlert', lang)}
        </button>
      </div>

      {/* create form */}
      {creating && (
        <div className="flex flex-col gap-2.5 rounded-lg bg-card p-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label={lang === 'fa' ? 'نماد' : 'Symbol'}>
              <input
                value={alertSymbol}
                onChange={(e) => setAlertSymbol(e.target.value.toUpperCase())}
                className="w-full bg-transparent text-xs outline-none"
                dir="ltr"
              />
            </Field>
            <Field label={t('timeframes', lang)}>
              <select
                value={alertInterval}
                onChange={(e) => setAlertInterval(e.target.value)}
                className="w-full bg-transparent text-xs outline-none"
                dir="ltr"
              >
                {['1m', '5m', '15m', '1h', '4h', '1d'].map((x) => (
                  <option key={x} className="bg-card">{x}</option>
                ))}
              </select>
            </Field>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] text-muted-foreground">{t('alertType', lang)}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['price_above', t('priceAbove', lang)],
                  ['price_below', t('priceBelow', lang)],
                  ['ma_cross', t('maCross', lang)],
                  ['script_condition', t('scriptCondition', lang)],
                ] as [AlertKind, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setKind(k)}
                  className={cn(
                    'rounded-md px-2 py-2 text-[11px] font-medium transition-colors',
                    kind === k ? 'bg-primary text-white' : 'bg-secondary/60 text-muted-foreground hover:bg-secondary'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {(kind === 'price_above' || kind === 'price_below') && (
            <Field label={t('threshold', lang)}>
              <input
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                type="number"
                placeholder={bars.length ? String(bars[bars.length - 1].close.toFixed(2)) : '0'}
                className="w-full bg-transparent text-xs tabular-nums outline-none"
                dir="ltr"
              />
            </Field>
          )}

          {kind === 'ma_cross' && (
            <div className="grid grid-cols-2 gap-2">
              <NumInput label={t('fastLen', lang)} value={maFast} onChange={setMaFast} />
              <NumInput label={t('slowLen', lang)} value={maSlow} onChange={setMaSlow} />
              <Field label={t('maType', lang)}>
                <select value={maType} onChange={(e) => setMaType(e.target.value)} className="w-full bg-transparent text-xs outline-none" dir="ltr">
                  {['EMA', 'SMA', 'WMA'].map((x) => (
                    <option key={x} className="bg-card">{x}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('condition', lang)}>
                <select value={maDir} onChange={(e) => setMaDir(e.target.value as 'over' | 'under')} className="w-full bg-transparent text-xs outline-none">
                  <option value="over" className="bg-card">{lang === 'fa' ? 'کراس به بالا' : 'Cross up'}</option>
                  <option value="under" className="bg-card">{lang === 'fa' ? 'کراس به پایین' : 'Cross down'}</option>
                </select>
              </Field>
            </div>
          )}

          {kind === 'script_condition' && (
            <div className="flex flex-col gap-2">
              {availableConditions.length === 0 ? (
                <p className="rounded-md bg-yellow-500/10 p-2 text-[11px] text-yellow-500">
                  {lang === 'fa'
                    ? 'ابتدا اسکریپتی با alertcondition روی چارت فعال کنید (مثلاً قالب MACD یا Supertrend)'
                    : 'First add a script with alertcondition() to the chart (e.g. MACD or Supertrend template)'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {availableConditions.map((c) => (
                    <button
                      key={c.uid + c.title}
                      onClick={() => {
                        setScriptId('')
                        setSelectedCode(c.code)
                        setConditionTitle(c.title)
                      }}
                      className={cn(
                        'rounded-md px-2 py-1.5 text-[11px]',
                        conditionTitle === c.title ? 'bg-primary text-white' : 'bg-secondary/60'
                      )}
                      dir="ltr"
                    >
                      {c.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {(kind === 'script_condition' || kind === 'ma_cross') && (
            <div className="rounded-md border border-border bg-secondary/30 p-2.5">
              <p className="mb-2 text-[11px] font-semibold">{t('compound', lang)}</p>
              <div className="grid grid-cols-3 gap-2">
                <Field label={t('combineWith', lang)}>
                  <select
                    value={priceCond}
                    onChange={(e) => setPriceCond(e.target.value as 'none' | 'above' | 'below')}
                    className="w-full bg-transparent text-xs outline-none"
                    dir="ltr"
                  >
                    <option value="none" className="bg-card">—</option>
                    <option value="above" className="bg-card">&gt;</option>
                    <option value="below" className="bg-card">&lt;</option>
                  </select>
                </Field>
                <Field label={t('threshold', lang)}>
                  <input
                    value={priceValue}
                    onChange={(e) => setPriceValue(e.target.value)}
                    type="number"
                    disabled={priceCond === 'none'}
                    className="w-full bg-transparent text-xs tabular-nums outline-none disabled:opacity-40"
                    dir="ltr"
                  />
                </Field>
                <Field label={t('condition', lang)}>
                  <select
                    value={logic}
                    onChange={(e) => setLogic(e.target.value as 'any' | 'all')}
                    className="w-full bg-transparent text-xs outline-none"
                    dir="ltr"
                  >
                    <option value="all" className="bg-card">{t('logicAll', lang)}</option>
                    <option value="any" className="bg-card">{t('logicAny', lang)}</option>
                  </select>
                </Field>
              </div>
            </div>
          )}

          {/* delivery channels */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground">{t('configBoth', lang)}:</span>
            <button
              onClick={() => setNotifyTelegram((v) => !v)}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-[11px] font-medium',
                notifyTelegram ? 'bg-sky-600 text-white' : 'bg-secondary/60 text-muted-foreground'
              )}
            >
              {t('sendTelegram', lang)}
            </button>
            <button
              onClick={() => setNotifyWebhook((v) => !v)}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-[11px] font-medium',
                notifyWebhook ? 'bg-emerald-600 text-white' : 'bg-secondary/60 text-muted-foreground'
              )}
            >
              {t('sendWebhook', lang)}
            </button>
          </div>

          <button
            onClick={createAlert}
            className="rounded-md bg-primary py-2 text-xs font-semibold text-white hover:bg-primary/90"
          >
            {t('createAlert', lang)}
          </button>
        </div>
      )}

      {/* list */}
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : alerts.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
          <Bell className="h-8 w-8 opacity-40" />
          <p className="text-xs">{t('noAlerts', lang)}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {alerts.map((a) => (
            <div key={a.id} className="rounded-lg bg-card p-2.5">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-md',
                    a.enabled ? 'bg-primary/15 text-primary' : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {a.status === 'triggered' ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold" dir="ltr">
                    {a.symbol} <span className="text-muted-foreground">· {a.interval}</span>
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground" dir="ltr">
                    {kindLabel(a.kind)}
                    {a.threshold !== null ? ` ${fmtPrice(a.threshold)}` : ''}
                    {a.conditionTitle ? ` — ${a.conditionTitle}` : ''}
                    {a.priceCond && a.priceValue !== null ? ` ${a.logic === 'all' ? '&&' : '||'} price ${a.priceCond === 'above' ? '>' : '<'} ${fmtPrice(a.priceValue)}` : ''}
                    {a.kind === 'ma_cross' && a.message
                      ? ` — ${(() => {
                          try {
                            const cfg = JSON.parse(a.message)
                            return `${cfg.type} ${cfg.fast}/${cfg.slow} ${cfg.dir === 'under' ? '↓' : '↑'}`
                          } catch {
                            return ''
                          }
                        })()}`
                      : ''}
                  </p>
                </div>
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[9px] font-medium',
                    a.status === 'triggered'
                      ? 'bg-green-500/15 text-green-400'
                      : a.enabled
                        ? 'bg-blue-500/15 text-blue-400'
                        : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {a.status === 'triggered' ? t('triggered', lang) : a.enabled ? t('active', lang) : t('paused', lang)}
                </span>
                {/* delivery badges */}
                <button
                  onClick={() => toggleChannel(a, 'notifyTelegram')}
                  title={t('sendTelegram', lang)}
                  className={cn(
                    'rounded px-1 py-0.5 text-[9px] font-bold',
                    a.notifyTelegram ? 'bg-sky-600 text-white' : 'bg-secondary text-muted-foreground'
                  )}
                  dir="ltr"
                >
                  TG
                </button>
                <button
                  onClick={() => toggleChannel(a, 'notifyWebhook')}
                  title={t('sendWebhook', lang)}
                  className={cn(
                    'rounded px-1 py-0.5 text-[9px] font-bold',
                    a.notifyWebhook ? 'bg-emerald-600 text-white' : 'bg-secondary text-muted-foreground'
                  )}
                  dir="ltr"
                >
                  WH
                </button>
                <button onClick={() => toggleAlert(a)} className="px-1 text-[10px] text-muted-foreground hover:text-foreground">
                  {a.enabled ? '⏸' : '▶'}
                </button>
                <button onClick={() => deleteAlert(a)} className="text-muted-foreground hover:text-destructive">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setExpanded(expanded === a.id ? null : a.id)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  {expanded === a.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>
              {expanded === a.id && (
                <div className="mt-2 border-t border-border pt-2">
                  <p className="mb-1 text-[10px] font-medium text-muted-foreground">
                    {t('triggerHistory', lang)} ({a.triggeredCount})
                  </p>
                  {a.events.length === 0 ? (
                    <p className="text-[10px] text-muted-foreground">{t('neverTriggered', lang)}</p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {a.events.map((ev) => (
                        <div key={ev.id} className="flex items-center justify-between text-[10px] text-muted-foreground" dir="ltr">
                          <span>
                            {fmtPrice(ev.price)}
                            {ev.delivered && (
                              <span className="ms-1.5 rounded bg-sky-600/20 px-1 text-[8px] font-bold text-sky-400">
                                {ev.delivered === 'both' ? 'TG+WH' : ev.delivered === 'telegram' ? 'TG' : 'WH'}
                              </span>
                            )}
                          </span>
                          <span>{new Date(ev.createdAt).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 rounded-md bg-secondary/60 px-2.5 py-2">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

function NumInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 rounded-md bg-secondary/60 px-2.5 py-2">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 1)}
        className="w-full bg-transparent text-xs tabular-nums outline-none"
        dir="ltr"
      />
    </label>
  )
}

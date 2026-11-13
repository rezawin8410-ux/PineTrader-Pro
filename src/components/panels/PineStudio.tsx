'use client'

// Pine Studio — code editor, params panel, console, save, add to chart
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { useKlines } from '@/lib/store/klines'
import { runPineScript } from '@/lib/pine/engine'
import { PINE_TEMPLATES, STARTER_SCRIPT } from '@/lib/pine/examples'
import type { RunResult, InputDesc } from '@/lib/pine/types'
import { PineEditor } from '@/components/PineEditor'
import { BacktestPanel } from '@/components/panels/BacktestPanel'
import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  Play,
  Save,
  Plus,
  Layers,
  Loader2,
  ChevronDown,
  ChevronUp,
  Bug,
  Trash2,
  FileCode,
  Bot,
} from 'lucide-react'

interface SavedScript {
  id: string
  name: string
  type: string
  updatedAt: string
}

export function PineStudio() {
  const lang = useApp((s) => s.lang)
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const addIndicator = useApp((s) => s.addIndicator)
  const { bars } = useKlines(symbol, interval, 500, false)

  const [code, setCode] = useState(STARTER_SCRIPT)
  const [name, setName] = useState('My Indicator')
  const [scriptId, setScriptId] = useState<string | null>(null)
  const [result, setResult] = useState<RunResult | null>(null)
  const [params, setParams] = useState<Record<number, number | boolean | string>>({})
  const [savedList, setSavedList] = useState<SavedScript[]>([])
  const [running, setRunning] = useState(false)
  const [showParams, setShowParams] = useState(true)
  const [showScripts, setShowScripts] = useState(false)
  const [showBacktest, setShowBacktest] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const refreshSaved = useCallback(() => {
    fetch('/api/scripts')
      .then((r) => r.json())
      .then((j) => setSavedList(j.data || []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    refreshSaved()
  }, [refreshSaved])

  const runScript = useCallback(
    (overrides?: Record<number, number | boolean | string>) => {
      if (!bars.length) {
        toast.error(lang === 'fa' ? 'دیتای چارت هنوز بارگذاری نشده' : 'Chart data not loaded yet')
        return
      }
      setRunning(true)
      // let UI update before heavy sync work
      setTimeout(() => {
        const res = runPineScript(code, bars, {
          symbol,
          timeFrame: interval,
          paramOverrides: overrides ?? params,
        })
        setResult(res)
        setRunning(false)
        if (!res.ok) {
          setShowParams(false)
        } else {
          // merge discovered inputs into params state
          const next = { ...params }
          let changed = false
          for (const inp of res.inputs) {
            if (!(inp.id in next)) {
              next[inp.id] = inp.defval
              changed = true
            }
          }
          if (changed) setParams(next)
        }
      }, 30)
    },
    [bars, code, symbol, interval, params, lang]
  )

  const onParamChange = (inp: InputDesc, value: number | boolean | string) => {
    const next = { ...params, [inp.id]: value }
    setParams(next)
    if (bars.length) {
      const res = runPineScript(code, bars, { symbol, timeFrame: interval, paramOverrides: next })
      setResult(res)
    }
  }

  const addToChart = () => {
    if (!result?.ok) {
      runScript()
      toast.info(lang === 'fa' ? 'ابتدا اسکریپت اجرا شد' : 'Script was run first')
      return
    }
    if (!result.ok) return
    addIndicator(result.meta.shortTitle || result.meta.title, code, { ...params })
    toast.success(lang === 'fa' ? 'روی چارت فعال شد — تب چارت را ببینید' : 'Added to chart — check the Chart tab')
  }

  const saveScript = async () => {
    const finalName = (saveName || name).trim() || 'Untitled'
    try {
      if (scriptId) {
        await fetch(`/api/scripts/${scriptId}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: finalName, code, type: result?.meta.kind === 'strategy' ? 'strategy' : 'indicator' }),
        })
        toast.success(t('saved', lang))
      } else {
        const res = await fetch('/api/scripts', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: finalName, code, type: result?.meta.kind === 'strategy' ? 'strategy' : 'indicator' }),
        })
        const j = await res.json()
        if (j.data?.id) setScriptId(j.data.id)
        toast.success(t('saved', lang))
      }
      setName(finalName)
      setShowSaveDialog(false)
      refreshSaved()
    } catch {
      toast.error(t('error', lang))
    }
  }

  const loadSaved = async (s: SavedScript) => {
    try {
      const res = await fetch(`/api/scripts/${s.id}`)
      const j = await res.json()
      if (j.data) {
        setCode(j.data.code)
        setName(j.data.name)
        setScriptId(j.data.id)
        setParams({})
        setResult(null)
        setShowScripts(false)
      }
    } catch {}
  }

  const deleteSaved = async (s: SavedScript) => {
    if (!confirm(t('confirmDelete', lang))) return
    await fetch(`/api/scripts/${s.id}`, { method: 'DELETE' })
    if (scriptId === s.id) setScriptId(null)
    refreshSaved()
  }

  const newScript = () => {
    setCode(STARTER_SCRIPT)
    setName('My Indicator')
    setScriptId(null)
    setParams({})
    setResult(null)
  }

  const loadTemplate = (id: string) => {
    const tpl = PINE_TEMPLATES.find((x) => x.id === id)
    if (!tpl) return
    setCode(tpl.code)
    setName(tpl.name)
    setScriptId(null)
    setParams({})
    setResult(null)
    setShowScripts(false)
  }

  const errorLine = result?.error?.line ?? 0

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden p-2">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setShowScripts((v) => !v)}
          className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
        >
          <FileCode className="h-3.5 w-3.5" />
          {t('templates', lang)}
          {showScripts ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
        <button
          onClick={newScript}
          className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
        >
          <Plus className="h-3.5 w-3.5" />
          {t('newScript', lang)}
        </button>
        <button
          onClick={() => {
            setSaveName(name)
            setShowSaveDialog(true)
          }}
          className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
        >
          <Save className="h-3.5 w-3.5" />
          {scriptId ? t('save', lang) : t('saveAs', lang)}
        </button>
        <button
          onClick={() => runScript()}
          disabled={running}
          className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-50"
        >
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
          {t('run', lang)}
        </button>
        <button
          onClick={addToChart}
          className="flex h-8 items-center gap-1.5 rounded-md bg-green-600 px-2.5 text-xs font-medium text-white hover:bg-green-600/90"
        >
          <Layers className="h-3.5 w-3.5" />
          {t('addToChart', lang)}
        </button>
        {result?.ok && result.meta.kind === 'strategy' && (
          <button
            onClick={() => setShowBacktest(true)}
            className="flex h-8 items-center gap-1.5 rounded-md bg-orange-600 px-2.5 text-xs font-medium text-white hover:bg-orange-600/90"
          >
            <Bot className="h-3.5 w-3.5" />
            {t('backtest', lang)}
          </button>
        )}
        <span className="ms-auto rounded bg-secondary px-2 py-1 text-[11px] text-muted-foreground" dir="ltr">
          {name} · {symbol} · {interval}
        </span>
      </div>

      {/* templates drawer */}
      {showScripts && (
        <div ref={listRef} className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg bg-card p-2 sm:grid-cols-3 md:grid-cols-4">
          {PINE_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              onClick={() => loadTemplate(tpl.id)}
              className="rounded-md bg-secondary/60 p-2 text-start transition-colors hover:bg-secondary"
            >
              <span className="block truncate text-[11px] font-semibold">{lang === 'fa' ? tpl.nameFa : tpl.name}</span>
              <span className="text-[9px] text-muted-foreground">{tpl.kind}</span>
            </button>
          ))}
          {savedList.length > 0 && (
            <div className="col-span-full mt-1 border-t border-border pt-2">
              <p className="mb-1.5 text-[10px] font-medium text-muted-foreground">{t('savedScripts', lang)}</p>
              <div className="flex flex-wrap gap-1.5">
                {savedList.map((s) => (
                  <span
                    key={s.id}
                    className="flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-[11px]"
                  >
                    <button onClick={() => loadSaved(s)} className="hover:text-primary">
                      {s.name}
                    </button>
                    <button onClick={() => deleteSaved(s)} className="text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* params panel */}
      {result?.ok && result.inputs.length > 0 && (
        <div className="rounded-lg bg-card p-2.5">
          <button
            onClick={() => setShowParams((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-semibold"
          >
            <span>
              {t('params', lang)} ({result.inputs.length})
            </span>
            {showParams ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {showParams && (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {result.inputs.map((inp) => (
                <ParamControl key={inp.id} inp={inp} value={params[inp.id]} onChange={(v) => onParamChange(inp, v)} lang={lang} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* editor */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <PineEditor value={code} onChange={setCode} minHeight="100%" />
      </div>

      {/* console */}
      <div className="max-h-28 shrink-0 overflow-y-auto rounded-lg bg-black/40 p-2 font-mono text-[11px]" dir="ltr">
        {result === null ? (
          <p className="text-muted-foreground">{'// '} {t('console', lang)} — press Run</p>
        ) : result.ok ? (
          <p className="text-green-400">
            ✓ {t('compiled', lang)} — {result.plots.length} {t('plotsFound', lang)}, {result.inputs.length}{' '}
            {t('inputsFound', lang)}, {result.bars} bars, {t('runTime', lang)}: {result.runtimeMs}ms
          </p>
        ) : (
          <p className="text-red-400">
            ✗ {t('errors', lang)}: {result.error?.message} ({t('line', lang)} {result.error?.line})
          </p>
        )}
      </div>

      {/* backtest sheet */}
      <BacktestPanel open={showBacktest} onOpenChange={setShowBacktest} result={result} lang={lang} />

      {/* save dialog */}
      {showSaveDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowSaveDialog(false)}>
          <div className="w-full max-w-sm rounded-xl bg-card p-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-3 text-sm font-semibold">{t('scriptName', lang)}</h3>
            <input
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              className="w-full rounded-md bg-secondary px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
              dir="ltr"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowSaveDialog(false)} className="rounded-md bg-secondary px-3 py-1.5 text-xs">
                {t('cancel', lang)}
              </button>
              <button onClick={saveScript} className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white">
                {t('save', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {errorLine > 0 && !result?.ok && (
        <div className="absolute" />
      )}
    </div>
  )
}

function ParamControl({
  inp,
  value,
  onChange,
  lang,
}: {
  inp: InputDesc
  value: number | boolean | string | undefined
  onChange: (v: number | boolean | string) => void
  lang: 'fa' | 'en'
}) {
  const v = value ?? inp.defval
  if (inp.kind === 'bool') {
    return (
      <label className="flex items-center justify-between gap-2 rounded-md bg-secondary/60 px-2.5 py-2">
        <span className="truncate text-[11px]" dir="ltr">
          {inp.title}
        </span>
        <button
          onClick={() => onChange(!v)}
          className={cn(
            'relative h-5 w-9 rounded-full transition-colors',
            v ? 'bg-primary' : 'bg-muted-foreground/40'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all',
              v ? 'start-[18px]' : 'start-0.5'
            )}
          />
        </button>
      </label>
    )
  }
  if (inp.kind === 'color') {
    return (
      <label className="flex items-center justify-between gap-2 rounded-md bg-secondary/60 px-2.5 py-2">
        <span className="truncate text-[11px]" dir="ltr">
          {inp.title}
        </span>
        <input
          type="color"
          value={String(v)}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
        />
      </label>
    )
  }
  if (inp.kind === 'string' && inp.options) {
    return (
      <label className="flex flex-col gap-1 rounded-md bg-secondary/60 px-2.5 py-2">
        <span className="truncate text-[11px] text-muted-foreground" dir="ltr">
          {inp.title}
        </span>
        <select
          value={String(v)}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent text-xs outline-none"
          dir="ltr"
        >
          {inp.options.map((o) => (
            <option key={o} value={o} className="bg-card">
              {o}
            </option>
          ))}
        </select>
      </label>
    )
  }
  if (inp.kind === 'source') {
    return (
      <label className="flex flex-col gap-1 rounded-md bg-secondary/60 px-2.5 py-2">
        <span className="truncate text-[11px] text-muted-foreground" dir="ltr">
          {inp.title}
        </span>
        <select
          value={String(v)}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent text-xs outline-none"
          dir="ltr"
        >
          {['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'volume'].map((o) => (
            <option key={o} value={o} className="bg-card">
              {o}
            </option>
          ))}
        </select>
      </label>
    )
  }
  // int / float
  const step = inp.step ?? (inp.kind === 'int' ? 1 : 0.1)
  return (
    <label className="flex flex-col gap-1 rounded-md bg-secondary/60 px-2.5 py-2">
      <span className="truncate text-[11px] text-muted-foreground" dir="ltr">
        {inp.title}
      </span>
      <input
        type="number"
        value={typeof v === 'number' ? v : Number(v) || 0}
        min={inp.minval}
        max={inp.maxval}
        step={step}
        onChange={(e) => onChange(inp.kind === 'int' ? Math.round(Number(e.target.value)) : Number(e.target.value))}
        className="w-full bg-transparent text-xs tabular-nums outline-none"
        dir="ltr"
      />
    </label>
  )
}

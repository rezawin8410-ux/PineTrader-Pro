'use client'

// Pine Studio — code editor, params panel, console, save, add to chart,
// language dictionary, debug panel, import/export, version history
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { useKlines } from '@/lib/store/klines'
import { runPineScript } from '@/lib/pine/engine'
import { PINE_TEMPLATES, STARTER_SCRIPT, TEMPLATE_CATEGORIES } from '@/lib/pine/examples'
import { PINE_REFERENCE, REF_GROUPS } from '@/lib/pine/reference'
import type { RunResult, InputDesc } from '@/lib/pine/types'
import { PineEditor } from '@/components/PineEditor'
import { BacktestPanel } from '@/components/panels/BacktestPanel'
import { AiDialog, AiFixDialog } from '@/components/panels/AiShared'
import { askAI } from '@/lib/ai'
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
  Trash2,
  FileCode,
  Bot,
  BookOpen,
  Bug,
  Upload,
  Download,
  History,
  RotateCcw,
  Search,
  Sparkles,
  Wrench,
  Gauge,
} from 'lucide-react'

interface SavedScript {
  id: string
  name: string
  type: string
  updatedAt: string
}

interface ScriptVersion {
  id: string
  createdAt: string
  preview: string
}

export function PineStudio() {
  const lang = useApp((s) => s.lang)
  const theme = useApp((s) => s.theme)
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const addIndicator = useApp((s) => s.addIndicator)
  const setStudioCodeStore = useApp((s) => s.setStudioCode)
  const setStudioErrorStore = useApp((s) => s.setStudioError)
  const studioCodeStore = useApp((s) => s.studioCode)
  const aiStudioCode = useApp((s) => s.aiStudioCode)
  const { bars } = useKlines(symbol, interval, 500, false)

  const [code, setCodeState] = useState(() => studioCodeStore || STARTER_SCRIPT)
  const [name, setName] = useState('My Indicator')
  const [scriptId, setScriptId] = useState<string | null>(null)
  const [result, setResult] = useState<RunResult | null>(null)
  const [params, setParams] = useState<Record<number, number | boolean | string>>({})
  const [savedList, setSavedList] = useState<SavedScript[]>([])
  const [running, setRunning] = useState(false)
  const [showParams, setShowParams] = useState(true)
  const [showScripts, setShowScripts] = useState(false)
  const [tplCategory, setTplCategory] = useState<string>('all')
  const [tplSearch, setTplSearch] = useState('')
  const [showBacktest, setShowBacktest] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [showDict, setShowDict] = useState(false)
  const [dictSearch, setDictSearch] = useState('')
  const [dictGroup, setDictGroup] = useState<string>('all')
  const [showDebug, setShowDebug] = useState(false)
  const [showVersions, setShowVersions] = useState(false)
  const [versions, setVersions] = useState<ScriptVersion[]>([])
  const [showAiFix, setShowAiFix] = useState(false)
  const [showAiExplain, setShowAiExplain] = useState(false)
  const [showAiReview, setShowAiReview] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const showDebugRef = useRef(false)
  useEffect(() => {
    showDebugRef.current = showDebug
  }, [showDebug])

  // sync editor code with the global store (AI assistant reads it; survives tab switches)
  const codeRef = useRef(code)
  useEffect(() => {
    codeRef.current = code
  })
  const setCode = useCallback(
    (c: string | ((prev: string) => string)) => {
      const next = typeof c === 'function' ? c(codeRef.current) : c
      codeRef.current = next
      setCodeState(next)
      setStudioCodeStore(next)
    },
    [setStudioCodeStore]
  )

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
    (overrides?: Record<number, number | boolean | string>, debug?: boolean, codeOverride?: string) => {
      const withDebug = debug ?? showDebugRef.current
      if (!bars.length) {
        toast.error(lang === 'fa' ? 'دیتای چارت هنوز بارگذاری نشده' : 'Chart data not loaded yet')
        return
      }
      setRunning(true)
      // let UI update before heavy sync work
      setTimeout(() => {
        const res = runPineScript(codeOverride ?? code, bars, {
          symbol,
          timeFrame: interval,
          paramOverrides: overrides ?? params,
          debug: withDebug,
        })
        setResult(res)
        setStudioErrorStore(res.ok ? null : `${res.error?.message} (line ${res.error?.line})`)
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
    [bars, code, symbol, interval, params, lang, setStudioErrorStore]
  )

  // ---- AI handoff: code generated/fixed in the AI panel lands here ----
  const handoffRef = useRef(runScript)
  useEffect(() => {
    handoffRef.current = runScript
  })
  const barsRef = useRef(bars)
  useEffect(() => {
    barsRef.current = bars
  })
  useEffect(() => {
    if (!aiStudioCode) return
    const nonce = aiStudioCode.nonce
    // deferred so the effect does not synchronously setState (react-hooks/set-state-in-effect)
    const id = setTimeout(() => {
      const fresh = useApp.getState().aiStudioCode
      if (!fresh || fresh.nonce !== nonce) return
      setCode(fresh.code)
      setScriptId(null)
      setParams({})
      setResult(null)
      toast.success(lang === 'fa' ? 'کد AI در استودیو بارگذاری شد' : 'AI code loaded into Studio')
      // bars may still be loading on a fresh mount — poll briefly, then auto-run
      const tryRun = (n: number) => {
        if (barsRef.current.length) handoffRef.current(undefined, false, fresh.code)
        else if (n < 40) setTimeout(() => tryRun(n + 1), 250)
      }
      tryRun(0)
    }, 60)
    return () => clearTimeout(id)
  }, [aiStudioCode?.nonce])

  const onParamChange = (inp: InputDesc, value: number | boolean | string) => {
    const next = { ...params, [inp.id]: value }
    setParams(next)
    if (bars.length) {
      const res = runPineScript(code, bars, { symbol, timeFrame: interval, paramOverrides: next, debug: showDebug })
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

  // ---- import / export ----
  const exportScript = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${(name || 'script').replace(/\s+/g, '-').toLowerCase()}.pine`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importFile = async (file: File) => {
    try {
      const text = await file.text()
      setCode(text)
      setName(file.name.replace(/\.(pine|txt)$/i, ''))
      setScriptId(null)
      setParams({})
      setResult(null)
      toast.success(t('imported', lang))
    } catch {
      toast.error(t('error', lang))
    }
  }

  // ---- versions ----
  const openVersions = async () => {
    if (!scriptId) return
    setShowVersions(true)
    try {
      const r = await fetch(`/api/scripts/${scriptId}/versions`).then((x) => x.json())
      setVersions(r.data || [])
    } catch {}
  }

  const restoreVersion = async (v: ScriptVersion) => {
    if (!scriptId) return
    try {
      const r = await fetch(`/api/scripts/${scriptId}/versions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ versionId: v.id }),
      }).then((x) => x.json())
      if (r.data?.code) {
        setCode(r.data.code)
        setResult(null)
        setParams({})
        setShowVersions(false)
        toast.success(t('restored', lang))
      }
    } catch {}
  }

  // ---- dictionary insert ----
  const insertIntoCode = (text: string) => {
    setCode((prev) => prev + (prev.endsWith('\n') ? '' : '\n') + text + '\n')
  }

  const errorLine = result?.error?.line ?? 0
  const filteredDict = PINE_REFERENCE.filter((e) => {
    if (dictGroup !== 'all' && e.group !== dictGroup) return false
    if (!dictSearch) return true
    const q = dictSearch.toLowerCase()
    return e.name.toLowerCase().includes(q) || e.desc.toLowerCase().includes(q) || e.descFa.includes(dictSearch)
  })
  const filteredTemplates = PINE_TEMPLATES.filter((tp) => {
    if (tplCategory !== 'all' && tp.category !== tplCategory) return false
    if (!tplSearch) return true
    const q = tplSearch.toLowerCase()
    return tp.name.toLowerCase().includes(q) || tp.nameFa.includes(tplSearch)
  })

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden p-2">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setShowScripts((v) => !v)}
          className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
        >
          <FileCode className="h-3.5 w-3.5" />
          {t('templates', lang)} ({PINE_TEMPLATES.length})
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
        {/* tools menu */}
        <button
          onClick={() => setShowDict(true)}
          className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
          title={t('dictionaryHint', lang)}
        >
          <BookOpen className="h-3.5 w-3.5" />
          {t('dictionary', lang)}
        </button>
        <button
          onClick={() => {
            setShowDebug((v) => !v)
            if (!showDebug) runScript(undefined, true)
          }}
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium',
            showDebug ? 'bg-yellow-600 text-white' : 'bg-secondary hover:bg-secondary/70'
          )}
        >
          <Bug className="h-3.5 w-3.5" />
          {t('debug', lang)}
        </button>
        <button
          onClick={() => setShowAiExplain(true)}
          disabled={!code.trim()}
          className="flex h-8 items-center gap-1.5 rounded-md bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-600/90 disabled:opacity-50"
          title={t('aiExplainCode', lang)}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t('aiExplainCode', lang)}
        </button>
        <button
          onClick={() => setShowAiReview(true)}
          disabled={!code.trim()}
          className="flex h-8 items-center gap-1.5 rounded-md bg-fuchsia-600 px-2.5 text-xs font-medium text-white hover:bg-fuchsia-600/90 disabled:opacity-50"
          title={t('aiReviewTitle', lang)}
        >
          <Gauge className="h-3.5 w-3.5" />
          {t('aiQuickReview', lang)}
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
        >
          <Upload className="h-3.5 w-3.5" />
          {t('importScript', lang)}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pine,.txt,.pine"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) importFile(f)
            e.target.value = ''
          }}
        />
        <button
          onClick={exportScript}
          className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
        >
          <Download className="h-3.5 w-3.5" />
          {t('exportScript', lang)}
        </button>
        {scriptId && (
          <button
            onClick={openVersions}
            className="flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
          >
            <History className="h-3.5 w-3.5" />
            {t('versionHistory', lang)}
          </button>
        )}
        <span className="ms-auto rounded bg-secondary px-2 py-1 text-[11px] text-muted-foreground" dir="ltr">
          {name} · {symbol} · {interval}
        </span>
      </div>

      {/* templates drawer */}
      {showScripts && (
        <div className="max-h-52 overflow-y-auto rounded-lg bg-card p-2">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="absolute start-2 top-1.5 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                placeholder={t('searchFn', lang)}
                className="h-7 w-36 rounded bg-secondary ps-7 text-[11px] outline-none"
              />
            </div>
            <button
              onClick={() => setTplCategory('all')}
              className={cn(
                'rounded px-2 py-1 text-[10px] font-medium',
                tplCategory === 'all' ? 'bg-primary text-white' : 'bg-secondary text-muted-foreground'
              )}
            >
              {t('all', lang)}
            </button>
            {TEMPLATE_CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setTplCategory(c.id)}
                className={cn(
                  'rounded px-2 py-1 text-[10px] font-medium',
                  tplCategory === c.id ? 'bg-primary text-white' : 'bg-secondary text-muted-foreground'
                )}
              >
                {lang === 'fa' ? c.labelFa : c.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
            {filteredTemplates.map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => loadTemplate(tpl.id)}
                className="rounded-md bg-secondary/60 p-2 text-start transition-colors hover:bg-secondary"
              >
                <span className="block truncate text-[11px] font-semibold">{lang === 'fa' ? tpl.nameFa : tpl.name}</span>
                <span className="text-[9px] text-muted-foreground">{tpl.kind} · {tpl.category}</span>
              </button>
            ))}
          </div>
          {savedList.length > 0 && (
            <div className="mt-2 border-t border-border pt-2">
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
        <PineEditor value={code} onChange={setCode} minHeight="100%" theme={theme} />
      </div>

      {/* debug panel */}
      {showDebug && (
        <div className="max-h-40 shrink-0 overflow-y-auto rounded-lg border border-yellow-600/30 bg-yellow-500/5 p-2">
          <p className="mb-1.5 text-[10px] font-bold text-yellow-500">
            {t('debugVars', lang)} — {t('debugHint', lang)}
          </p>
          {result?.ok && result.debugVars && result.debugVars.length > 0 ? (
            <table className="w-full text-[10px] tabular-nums" dir="ltr">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="p-1 text-start font-medium">{t('variable', lang)}</th>
                  <th className="p-1 text-start font-medium">var</th>
                  <th className="p-1 text-end font-medium">{t('lastValue', lang)}</th>
                  <th className="p-1 text-end font-medium">{t('minMax', lang)}</th>
                  <th className="p-1 text-start font-medium">sparkline</th>
                </tr>
              </thead>
              <tbody>
                {result.debugVars.slice(0, 24).map((v) => {
                  const nums = v.series.filter((x): x is number => x !== null && Number.isFinite(x))
                  const min = nums.length ? Math.min(...nums) : null
                  const max = nums.length ? Math.max(...nums) : null
                  const range = max !== null && min !== null ? max - min || 1 : 1
                  const spark = v.series
                    .map((x, i) => {
                      if (x === null || !Number.isFinite(x)) return null
                      const px = (i / Math.max(1, v.series.length - 1)) * 80
                      const py = 14 - ((x - (min ?? 0)) / range) * 12
                      return `${px.toFixed(1)},${py.toFixed(1)}`
                    })
                    .filter(Boolean)
                    .join(' ')
                  return (
                    <tr key={v.name} className="border-t border-border/50">
                      <td className="p-1 font-mono text-yellow-400">{v.name}</td>
                      <td className="p-1 text-muted-foreground">{v.isVar ? 'var' : ''}</td>
                      <td className="p-1 text-end font-medium">
                        {typeof v.last === 'number'
                          ? v.last.toPrecision(6)
                          : v.last !== null && typeof v.last === 'object' && '__source' in v.last
                            ? String((v.last as { __source: string }).__source)
                            : String(v.last ?? 'na')}
                      </td>
                      <td className="p-1 text-end text-muted-foreground">
                        {min !== null ? `${min.toPrecision(4)} / ${max?.toPrecision(4)}` : '—'}
                      </td>
                      <td className="p-1">
                        <svg width="80" height="14">
                          <polyline points={spark} fill="none" stroke="#eab308" strokeWidth="1" />
                        </svg>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <p className="p-2 text-[10px] text-muted-foreground">{lang === 'fa' ? 'ابتدا با دیباگ فعال اجرا کنید' : 'Run the script with debug enabled'}</p>
          )}
        </div>
      )}

      {/* console */}
      <div className="max-h-24 shrink-0 overflow-y-auto rounded-lg bg-black/40 p-2 font-mono text-[11px]" dir="ltr">
        {result === null ? (
          <p className="text-muted-foreground">{'// '} {t('console', lang)} — press Run</p>
        ) : result.ok ? (
          <p className="text-green-400">
            ✓ {t('compiled', lang)} — {result.plots.length} {t('plotsFound', lang)}, {result.inputs.length}{' '}
            {t('inputsFound', lang)}, {result.bars} bars, {t('runTime', lang)}: {result.runtimeMs}ms
            {result.debugVars ? `, debug: ${result.debugVars.length} vars` : ''}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-red-400">
              ✗ {t('errors', lang)}: {result.error?.message} ({t('line', lang)} {result.error?.line})
            </p>
            <button
              onClick={() => setShowAiFix(true)}
              className="flex items-center gap-1 rounded bg-violet-600 px-2 py-1 font-sans text-[11px] font-bold text-white hover:bg-violet-600/90"
            >
              <Wrench className="h-3 w-3" />
              {t('aiFixWithAi', lang)}
            </button>
          </div>
        )}
      </div>

      {/* ai fix dialog */}
      <AiFixDialog
        open={showAiFix}
        code={code}
        error={result?.error ?? { message: 'compile failed', line: 0 }}
        lang={lang}
        onClose={() => setShowAiFix(false)}
        onApply={(fixed) => {
          setShowAiFix(false)
          setCode(fixed)
          setParams({})
          setResult(null)
          setTimeout(() => runScript(undefined, false, fixed), 80)
        }}
      />

      {/* ai review & optimize dialog */}
      <AiFixDialog
        open={showAiReview}
        mode="review"
        title={t('aiReviewTitle', lang)}
        applyLabel={t('aiApplyOptimized', lang)}
        code={code}
        error={{ message: '', line: 0 }}
        lang={lang}
        onClose={() => setShowAiReview(false)}
        onApply={(optimized) => {
          setShowAiReview(false)
          setCode(optimized)
          setParams({})
          setResult(null)
          setTimeout(() => runScript(undefined, false, optimized), 80)
        }}
      />

      {/* ai explain dialog */}
      <AiDialog
        open={showAiExplain}
        title={t('aiExplainCode', lang)}
        lang={lang}
        onClose={() => setShowAiExplain(false)}
        run={() =>
          askAI('explain', { code, lang, symbol, interval }).then((r) => {
            if (r.ok && r.content) return r.content
            throw new Error(r.error || 'failed')
          })
        }
      />

      {/* backtest sheet */}
      <BacktestPanel
        open={showBacktest}
        onOpenChange={setShowBacktest}
        baseResult={result}
        code={code}
        bars={bars}
        symbol={symbol}
        interval={interval}
        params={params}
        lang={lang}
        onApplyParams={(p) => setParams((prev) => ({ ...prev, ...p }))}
      />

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

      {/* dictionary dialog */}
      {showDict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={() => setShowDict(false)}>
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl bg-card p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <BookOpen className="h-4 w-4 text-primary" />
                {t('dictionary', lang)} ({PINE_REFERENCE.length})
              </h3>
              <button onClick={() => setShowDict(false)} className="rounded-md p-1.5 hover:bg-secondary">
                ✕
              </button>
            </div>
            <p className="mb-2 text-[11px] text-muted-foreground">{t('dictionaryHint', lang)}</p>
            <input
              value={dictSearch}
              onChange={(e) => setDictSearch(e.target.value)}
              placeholder={t('searchFn', lang)}
              className="mb-2 w-full rounded-md bg-secondary px-3 py-2 text-xs outline-none"
              dir="ltr"
            />
            <div className="mb-2 flex flex-wrap gap-1">
              <button
                onClick={() => setDictGroup('all')}
                className={cn('rounded px-2 py-1 text-[10px] font-medium', dictGroup === 'all' ? 'bg-primary text-white' : 'bg-secondary text-muted-foreground')}
              >
                {t('all', lang)}
              </button>
              {REF_GROUPS.map((g) => (
                <button
                  key={g.id}
                  onClick={() => setDictGroup(g.id)}
                  className={cn('rounded px-2 py-1 text-[10px] font-medium', dictGroup === g.id ? 'bg-primary text-white' : 'bg-secondary text-muted-foreground')}
                >
                  {lang === 'fa' ? g.labelFa : g.label}
                </button>
              ))}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pe-1">
              {filteredDict.map((e) => (
                <div key={e.name} className="rounded-lg bg-secondary/50 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-[11px] font-bold text-primary" dir="ltr">{e.name}</code>
                    <button
                      onClick={() => {
                        insertIntoCode(e.example)
                        setShowDict(false)
                        toast.success(t('insert', lang) + ' ✓')
                      }}
                      className="rounded bg-primary px-2 py-1 text-[10px] font-bold text-white"
                    >
                      {t('insert', lang)}
                    </button>
                  </div>
                  <code className="mt-0.5 block text-[10px] text-muted-foreground" dir="ltr">{e.sig}</code>
                  <p className="mt-1 text-[11px]">{lang === 'fa' ? e.descFa : e.desc}</p>
                  <pre className="mt-1 overflow-x-auto rounded bg-black/40 p-1.5 text-[10px] text-green-400" dir="ltr">
                    {e.example}
                  </pre>
                </div>
              ))}
              {filteredDict.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">{t('na', lang)}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* versions dialog */}
      {showVersions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={() => setShowVersions(false)}>
          <div className="flex max-h-[70vh] w-full max-w-md flex-col rounded-xl bg-card p-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-2 text-sm font-bold">{t('versionHistory', lang)}</h3>
            {versions.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">{t('noVersions', lang)}</p>
            ) : (
              <div className="flex flex-col gap-1.5 overflow-y-auto">
                {versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-2 rounded-lg bg-secondary/50 p-2">
                    <div className="min-w-0">
                      <p className="truncate text-[11px]" dir="ltr">{v.preview}</p>
                      <p className="text-[10px] text-muted-foreground" dir="ltr">
                        {new Date(v.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      onClick={() => restoreVersion(v)}
                      className="flex shrink-0 items-center gap-1 rounded bg-primary px-2 py-1 text-[10px] font-bold text-white"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t('restore', lang)}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button onClick={() => setShowVersions(false)} className="mt-3 rounded-md bg-secondary py-2 text-xs">
              {t('close', lang)}
            </button>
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

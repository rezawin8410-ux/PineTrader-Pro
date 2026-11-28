// Shared AI assistant UI: markdown-ish renderer with Pine code cards + modal dialog
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { askAI, extractPine, splitAiSegments } from '@/lib/ai'
import { useApp } from '@/lib/store/app'
import { useKlines } from '@/lib/store/klines'
import { runPineScript } from '@/lib/pine/engine'
import { t, type Lang } from '@/lib/i18n'
import { toast } from 'sonner'
import { Loader2, Sparkles, Copy, Check, Wand2, Layers } from 'lucide-react'

// ---- inline text formatting: **bold**, `code`, headings, bullets ----
function InlineText({ text }: { text: string }) {
  const nodes = useMemo(() => {
    const out: React.ReactNode[] = []
    const re = /(\*\*[^*]+\*\*|`[^`]+`)/g
    let last = 0
    let m: RegExpExecArray | null
    let k = 0
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index))
      const tok = m[0]
      if (tok.startsWith('**')) out.push(<b key={k++}>{tok.slice(2, -2)}</b>)
      else out.push(<code key={k++} className="rounded bg-secondary px-1 py-0.5 font-mono text-[11px] text-primary" dir="ltr">{tok.slice(1, -1)}</code>)
      last = m.index + tok.length
    }
    if (last < text.length) out.push(text.slice(last))
    return out
  }, [text])
  return <>{nodes}</>
}

export function AiTextBlock({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <div className="flex flex-col gap-1">
      {lines.map((raw, i) => {
        const line = raw.trimEnd()
        if (!line.trim()) return <div key={i} className="h-1" />
        const heading = line.trimStart().match(/^#{1,4}\s+(.*)$/)
        if (heading) {
          return (
            <p key={i} className="mt-1 text-[12px] font-bold text-primary">
              <InlineText text={heading[1]} />
            </p>
          )
        }
        const bullet = line.trimStart().match(/^(?:[-*•]|\d+[.)])\s+(.*)$/)
        if (bullet) {
          return (
            <div key={i} className="flex items-start gap-1.5 ps-1">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-primary/70" />
              <span className="text-[12px] leading-5">
                <InlineText text={bullet[1]} />
              </span>
            </div>
          )
        }
        return (
          <p key={i} className="text-[12px] leading-5">
            <InlineText text={line} />
          </p>
        )
      })}
    </div>
  )
}

// ---- pine code card with actions ----
export function AiCodeCard({
  code,
  lang,
  compact,
}: {
  code: string
  lang: string
  compact?: boolean
}) {
  const lang_ = useApp((s) => s.lang)
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const pushStudioCode = useApp((s) => s.pushStudioCode)
  const addIndicator = useApp((s) => s.addIndicator)
  const { bars } = useKlines(symbol, interval, 500, false)
  const [copied, setCopied] = useState(false)
  const isPine = lang === 'pine'

  const copy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    })
  }

  const addChart = () => {
    if (!bars.length) {
      toast.error(lang_ === 'fa' ? 'دیتای چارت آماده نیست — چند لحظه صبر کنید' : 'Chart data not ready — try in a moment')
      return
    }
    const res = runPineScript(code, bars, { symbol, timeFrame: interval })
    if (res.ok) {
      addIndicator(res.meta.shortTitle || res.meta.title, code, {})
      toast.success(t('aiCompileOk', lang_), {
        action: { label: t('aiViewChart', lang_), onClick: () => useApp.getState().setTab('chart') },
      })
    } else {
      toast.error(`${t('aiCompileFail', lang_)} ${res.error?.message} (line ${res.error?.line})`)
    }
  }

  return (
    <div className="rounded-lg border border-border bg-black/50" dir="ltr">
      <div className="flex items-center justify-between gap-1 border-b border-border/60 px-2 py-1">
        <span className="text-[10px] font-bold text-green-400">{isPine ? 'Pine v5' : lang}</span>
        <div className="flex items-center gap-1">
          {isPine && (
            <>
              <button
                onClick={() => pushStudioCode(code)}
                className="flex items-center gap-1 rounded bg-secondary px-2 py-1 text-[10px] font-bold hover:bg-secondary/70"
              >
                <Wand2 className="h-3 w-3" />
                {t('aiOpenStudio', lang_)}
              </button>
              {!compact && (
                <button
                  onClick={addChart}
                  className="flex items-center gap-1 rounded bg-green-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-green-600/90"
                >
                  <Layers className="h-3 w-3" />
                  {t('aiAddChart', lang_)}
                </button>
              )}
            </>
          )}
          <button onClick={copy} className="rounded p-1 text-muted-foreground hover:text-foreground" title="copy">
            {copied ? <Check className="h-3.5 w-3.5 text-green-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
      <pre className={`overflow-x-auto p-2 font-mono ${compact ? 'max-h-40 text-[10px]' : 'max-h-64 text-[11px]'} leading-4 text-gray-200`}>
        {code}
      </pre>
    </div>
  )
}

// full AI reply renderer (prose + code cards)
export function AiContent({ text, compact }: { text: string; compact?: boolean }) {
  const segs = useMemo(() => splitAiSegments(text), [text])
  return (
    <div className="flex flex-col gap-2">
      {segs.map((s, i) =>
        s.kind === 'text' ? <AiTextBlock key={i} text={s.text} /> : <AiCodeCard key={i} code={s.code} lang={s.lang} compact={compact} />
      )}
    </div>
  )
}

// ---- modal dialog used by studio fix/explain, backtest coach, screener scan ----
export function AiDialog({
  open,
  title,
  lang,
  onClose,
  run, // async loader returning the AI text
}: {
  open: boolean
  title: string
  lang: Lang
  onClose: () => void
  run: () => Promise<string>
}) {
  if (!open) return null
  return <AiDialogInner title={title} lang={lang} onClose={onClose} run={run} />
}

function AiDialogInner({
  title,
  lang,
  onClose,
  run,
}: {
  title: string
  lang: Lang
  onClose: () => void
  run: () => Promise<string>
}) {
  const [loading, setLoading] = useState(true)
  const [content, setContent] = useState('')
  const [error, setError] = useState(false)
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })

  useEffect(() => {
    let alive = true
    runRef.current()
      .then((c) => {
        if (alive) setContent(c)
      })
      .catch(() => {
        if (alive) setError(true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-xl bg-card p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4 text-primary" />
            {title}
          </h3>
          <button onClick={onClose} className="rounded-md p-1.5 hover:bg-secondary">
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pe-1">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="text-xs">{t('aiThinking', lang)}</p>
            </div>
          ) : error ? (
            <p className="py-6 text-center text-xs text-red-400">{t('aiErr', lang)}</p>
          ) : (
            <AiContent text={content} />
          )}
        </div>
        <button onClick={onClose} className="mt-3 rounded-md bg-secondary py-2 text-xs">
          {t('close', lang)}
        </button>
      </div>
    </div>
  )
}

// ---- error-fix / optimize dialog: asks AI to fix a failing script or optimize an
// existing one, then applies the patched code to the studio ----
export function AiFixDialog({
  open,
  code,
  error,
  lang,
  onClose,
  onApply,
  mode = 'fix', // 'fix' = repair compile error · 'review' = review & optimize working code
  title, // optional custom dialog title (defaults per mode)
  applyLabel, // optional custom apply-button label (defaults per mode)
}: {
  open: boolean
  code: string
  error: { message: string; line: number }
  lang: Lang
  onClose: () => void
  onApply: (fixedCode: string) => void
  mode?: 'fix' | 'review'
  title?: string
  applyLabel?: string
}) {
  if (!open) return null
  return (
    <AiFixDialogInner
      code={code}
      error={error}
      lang={lang}
      onClose={onClose}
      onApply={onApply}
      mode={mode}
      title={title}
      applyLabel={applyLabel}
    />
  )
}

function AiFixDialogInner({
  code,
  error,
  lang,
  onClose,
  onApply,
  mode = 'fix',
  title,
  applyLabel,
}: {
  code: string
  error: { message: string; line: number }
  lang: Lang
  onClose: () => void
  onApply: (fixedCode: string) => void
  mode?: 'fix' | 'review'
  title?: string
  applyLabel?: string
}) {
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const [loading, setLoading] = useState(true)
  const [content, setContent] = useState('')
  const [failed, setFailed] = useState(false)
  const reqRef = useRef({ code, error, symbol, interval, mode })
  useEffect(() => {
    reqRef.current = { code, error, symbol, interval, mode }
  })

  useEffect(() => {
    let alive = true
    const { code: c, error: e, symbol: sy, interval: iv, mode: md } = reqRef.current
    const req =
      md === 'review'
        ? askAI('review', { lang, code: c, symbol: sy, interval: iv })
        : askAI('fix', { lang, code: c, error: e, symbol: sy, interval: iv })
    req
      .then((r) => {
        if (!alive) return
        if (r.ok && r.content) setContent(r.content)
        else setFailed(true)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
     
  }, [])

  const pine = content ? extractPine(content) : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-xl bg-card p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4 text-primary" />
            {title ?? t('aiFixSuggestion', lang)}
          </h3>
          <button onClick={onClose} className="rounded-md p-1.5 hover:bg-secondary">
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pe-1">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="text-xs">{t('aiThinking', lang)}</p>
            </div>
          ) : failed ? (
            <p className="py-6 text-center text-xs text-red-400">{t('aiErr', lang)}</p>
          ) : (
            <AiContent text={content} compact />
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-md bg-secondary py-2 text-xs">
            {t('close', lang)}
          </button>
          <button
            onClick={() => pine && onApply(pine)}
            disabled={!pine || loading}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary py-2 text-xs font-bold text-white disabled:opacity-40"
          >
            <Wand2 className="h-3.5 w-3.5" />
            {applyLabel ?? t('aiApplyFix', lang)}
          </button>
        </div>
      </div>
    </div>
  )
}

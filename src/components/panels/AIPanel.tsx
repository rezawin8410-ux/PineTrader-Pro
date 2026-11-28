// AI Assistant panel — chat with the Pine agent: generate scripts, fix errors,
// explain code, coach strategies. Quick actions operate on the current Studio script.
'use client'

import { useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { useKlines } from '@/lib/store/klines'
import { runPineScript } from '@/lib/pine/engine'
import { askAI } from '@/lib/ai'
import { AiContent } from '@/components/panels/AiShared'
import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Send, Sparkles, Eraser, Loader2, Wand2, BookOpen, Bug, GraduationCap, Lightbulb, Gauge, Copy } from 'lucide-react'

export function AIPanel() {
  const lang = useApp((s) => s.lang)
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const studioCode = useApp((s) => s.studioCode)
  const studioError = useApp((s) => s.studioError)
  const aiMsgs = useApp((s) => s.aiMsgs)
  const pushAiMsg = useApp((s) => s.pushAiMsg)
  const clearAiMsgs = useApp((s) => s.clearAiMsgs)
  const msgs = aiMsgs
  const { bars } = useKlines(symbol, interval, 500, false)

  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [msgs, busy])

  const push = (m: { role: 'user' | 'assistant'; content: string }) => pushAiMsg(m)

  const runAi = async (
    mode: 'generate' | 'fix' | 'explain' | 'coach' | 'chat' | 'review' | 'ideas',
    payload: Record<string, unknown>
  ) => {
    setBusy(true)
    const res = await askAI(mode, { lang, symbol, interval, history: msgs.slice(-8), ...payload })
    setBusy(false)
    if (res.ok && res.content) push({ role: 'assistant', content: res.content })
    else if (res.error === 'static-mode-no-provider')
      push({
        role: 'assistant',
        content:
          lang === 'fa'
            ? '**نسخه گیت‌هاب پیجز بدون سرور است** — برای استفاده از دستیار، پروایدر خودتان (سازگار با OpenAI) را در تب «تنظیمات» وارد کنید؛ کلید فقط در مرورگر خودتان ذخیره می‌شود.'
            : '**The GitHub Pages build has no server** — to use the assistant, configure your own OpenAI-compatible provider in Settings; the key stays in your browser only.',
      })
    else push({ role: 'assistant', content: `**${t('aiErr', lang)}**` })
  }

  const sendChat = () => {
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    push({ role: 'user', content: text })
    runAi('generate', { prompt: text })
  }

  // ---- quick actions ----
  const actBuild = () => {
    setInput(lang === 'fa' ? 'یک استراتژی بساز که: ' : 'Build a strategy that: ')
  }

  const actExplain = () => {
    if (!studioCode.trim()) {
      toast.error(t('aiNoScript', lang))
      return
    }
    push({ role: 'user', content: t('aiQuickExplain', lang) })
    runAi('explain', { code: studioCode })
  }

  const actFix = () => {
    if (!studioCode.trim()) {
      toast.error(t('aiNoScript', lang))
      return
    }
    if (!studioError) {
      toast.info(lang === 'fa' ? 'خطایی در اجرای قبلی ثبت نشده — کد را اجرا کنید' : 'No recorded error — run the script first')
      return
    }
    const lineMatch = studioError.match(/line (\d+)/)
    push({ role: 'user', content: `${t('aiQuickFix', lang)}: ${studioError}` })
    runAi('fix', {
      code: studioCode,
      error: { message: studioError.replace(/\s*\(line \d+\)\s*$/, ''), line: lineMatch ? Number(lineMatch[1]) : 0 },
    })
  }

  const actCoach = () => {
    if (!studioCode.trim()) {
      toast.error(t('aiNoScript', lang))
      return
    }
    if (!bars.length) {
      toast.error(lang === 'fa' ? 'دیتای چارت هنوز بارگذاری نشده' : 'Chart data not loaded yet')
      return
    }
    const res = runPineScript(studioCode, bars, { symbol, timeFrame: interval })
    if (!res.ok) {
      toast.error(`${res.error?.message} (line ${res.error?.line})`)
      return
    }
    if (res.meta.kind !== 'strategy' || !res.strategy) {
      toast.error(t('aiNoStrategy', lang))
      return
    }
    const s = res.strategy
    push({ role: 'user', content: t('aiQuickCoach', lang) })
    runAi('coach', {
      code: studioCode,
      stats: {
        netProfitPct: Math.round(s.netProfitPct * 100) / 100,
        winRatePct: Math.round(s.winRate * 10) / 10,
        totalTrades: s.totalTrades,
        maxDrawdownPct: Math.round(s.maxDrawdownPct * 100) / 100,
        sharpe: Math.round(s.sharpe * 100) / 100,
        profitFactor: Math.round(s.profitFactor * 100) / 100,
        avgTradePct: Math.round(s.avgTradePct * 100) / 100,
        bestTradePct: Math.round(s.bestTradePct * 100) / 100,
        worstTradePct: Math.round(s.worstTradePct * 100) / 100,
        longTrades: s.longTrades,
        shortTrades: s.shortTrades,
        buyHoldPct: Math.round(s.buyHoldPct * 100) / 100,
        exposurePct: Math.round(s.exposurePct * 10) / 10,
      },
    })
  }

  const actReview = () => {
    if (!studioCode.trim()) {
      toast.error(t('aiNoScript', lang))
      return
    }
    push({ role: 'user', content: t('aiQuickReview', lang) })
    runAi('review', { code: studioCode })
  }

  const actIdeas = () => {
    push({ role: 'user', content: `${t('aiQuickIdeas', lang)} — ${t('aiIdeasMsg', lang)}` })
    runAi('ideas', {})
  }

  const copyMsg = (text: string) => {
    navigator.clipboard.writeText(text).then(() => toast.success(t('copied', lang)))
  }

  // ---- Strategy Lab: one-click strategy archetypes ----
  const LAB: { fa: string; en: string; prompt: string }[] = [
    {
      fa: 'ترند فالوینگ',
      en: 'Trend-following',
      prompt:
        'Build a trend-following strategy: EMA200 regime filter (long only above it, short only below), entry when price pulls back and RSI crosses back above 50 (long) / below 50 (short), ATR-based stop-loss (1.5 x ATR) and take-profit (3 x ATR). Expose every parameter via input.*, add alertcondition for entries, plot the EMAs.',
    },
    {
      fa: 'میانگین‌بازگشتی',
      en: 'Mean-reversion',
      prompt:
        'Build a mean-reversion strategy: Bollinger Bands(20,2) + RSI extremes — long when close crosses back above the lower band with RSI < 30, exit at middle band or RSI > 55; short mirrored. Percent stop-loss 2%. Expose every parameter via input.*, add alertcondition, plot the bands.',
    },
    {
      fa: 'شکست کانال',
      en: 'Breakout',
      prompt:
        'Build a volatility breakout strategy: Donchian channel (highest high / lowest low over N bars) — long when close crosses above the previous upper channel, short when it crosses below the previous lower one. ATR stop-loss and take-profit, optional volume confirmation (volume > ta.sma(volume,20) with an input.bool toggle). Expose every parameter, add alertcondition, plot the channel.',
    },
    {
      fa: 'اسکالپ سریع',
      en: 'Scalping',
      prompt:
        'Build a scalping strategy for 5m-15m charts: EMA9/EMA21 cross as the trigger plus an RSI filter (RSI > 55 for long, RSI < 45 for short), quick take-profit 0.8% and tight stop-loss 0.5% (both tunable via input.*), plot the EMAs and entry shapes, add alertcondition.',
    },
    {
      fa: 'مبتنی بر حجم',
      en: 'Volume momentum',
      prompt:
        'Build a volume/momentum strategy: OBV rising over its own 20-bar EMA plus MFI crossing above 50 for longs (mirrored for shorts), entry on pullback to VWAP, ATR stop-loss and take-profit. Expose every parameter via input.*, add alertcondition, plot OBV in a sub-pane.',
    },
  ]

  const runLab = (a: { fa: string; en: string; prompt: string }) => {
    push({ role: 'user', content: `${lang === 'fa' ? a.fa : a.en} ${t('aiLabBuild', lang)}` })
    runAi('generate', { prompt: a.prompt })
  }

  const STARTERS: string[] = lang === 'fa'
    ? [
        'یک استراتژی کراس EMA با استاپ و تارگت بساز',
        'اسکریپت فعلی را ساده توضیح بده',
        'یک اندیکاتور موج شمار الیوت پیشنهاد بده',
        'چطور از request.security استفاده کنم؟',
      ]
    : [
        'Build an EMA-cross strategy with stop and target',
        'Explain the current script in simple words',
        'Suggest an Elliott-wave counter indicator',
        'How do I use request.security?',
      ]

  const QUICKS = [
    { id: 'build', icon: <Wand2 className="h-3 w-3" />, label: t('aiQuickBuild', lang), fn: actBuild },
    { id: 'explain', icon: <BookOpen className="h-3 w-3" />, label: t('aiQuickExplain', lang), fn: actExplain },
    { id: 'fix', icon: <Bug className="h-3 w-3" />, label: t('aiQuickFix', lang), fn: actFix },
    { id: 'review', icon: <Gauge className="h-3 w-3" />, label: t('aiQuickReview', lang), fn: actReview },
    { id: 'ideas', icon: <Lightbulb className="h-3 w-3" />, label: t('aiQuickIdeas', lang), fn: actIdeas },
    { id: 'coach', icon: <GraduationCap className="h-3 w-3" />, label: t('aiQuickCoach', lang), fn: actCoach },
  ]

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-2 overflow-hidden p-2">
      {/* header */}
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
          <Sparkles className="h-4 w-4 text-white" />
        </span>
        <div className="min-w-0 leading-none">
          <p className="text-sm font-extrabold">{t('ai', lang)}</p>
          <p className="mt-0.5 truncate text-[10px] text-muted-foreground" dir="ltr">
            {t('aiCtx', lang)}: {symbol} · {interval}
          </p>
        </div>
        {msgs.length > 0 && (
          <button
            onClick={() => clearAiMsgs()}
            className="ms-auto flex h-8 items-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium hover:bg-secondary/70"
          >
            <Eraser className="h-3.5 w-3.5" />
            {t('aiClear', lang)}
          </button>
        )}
      </div>

      {/* messages */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-card p-3 pe-1.5">
        {msgs.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
              <Sparkles className="h-6 w-6 text-primary" />
            </span>
            <p className="max-w-sm text-sm font-semibold">{t('aiHello', lang)}</p>
            <p className="max-w-sm text-[11px] text-muted-foreground">{t('aiHelloSub', lang)}</p>
            <div className="mt-2 flex max-w-md flex-wrap justify-center gap-1.5">
              {STARTERS.map((st) => (
                <button
                  key={st}
                  onClick={() => setInput(st)}
                  className="rounded-full border border-border bg-secondary/50 px-3 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {msgs.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-ee-sm bg-primary px-3 py-2 text-[12px] leading-5 text-white">
                    {m.content}
                  </p>
                </div>
              ) : (
                <div key={i} className="group rounded-2xl rounded-es-sm bg-secondary/50 px-3 py-2.5">
                  <AiContent text={m.content} />
                  <div className="mt-1 flex justify-start">
                    <button
                      onClick={() => copyMsg(m.content)}
                      className="flex items-center gap-1 rounded p-1 text-[10px] text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                      title={t('copied', lang)}
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )
            )}
            {busy && (
              <div className="flex items-center gap-2 rounded-2xl rounded-es-sm bg-secondary/50 px-3 py-2.5 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span className="text-[11px]">{t('aiThinking', lang)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* quick actions */}
      <div className="flex flex-wrap gap-1.5">
        {QUICKS.map((q) => (
          <button
            key={q.id}
            onClick={q.fn}
            disabled={busy}
            className="flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[11px] font-medium hover:border-primary hover:text-primary disabled:opacity-50"
          >
            {q.icon}
            {q.label}
          </button>
        ))}
      </div>

      {/* strategy lab */}
      <div className="rounded-lg border border-violet-500/30 bg-violet-500/5 p-2">
        <p className="mb-1.5 flex items-center gap-1 text-[10px] font-bold text-violet-400">
          <GraduationCap className="h-3.5 w-3.5" />
          {t('aiLab', lang)}
          <span className="font-medium text-muted-foreground">— {t('aiLabHint', lang)}</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          {LAB.map((a) => (
            <button
              key={a.en}
              onClick={() => runLab(a)}
              disabled={busy}
              className="flex h-7 items-center rounded-full border border-violet-500/40 bg-card px-2.5 text-[10px] font-medium text-violet-300 hover:bg-violet-500/20 disabled:opacity-50"
            >
              {lang === 'fa' ? a.fa : a.en}
            </button>
          ))}
        </div>
      </div>

      {/* input */}
      <div className={cn('flex items-end gap-1.5 rounded-xl border border-border bg-card p-1.5', busy && 'opacity-70')}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              sendChat()
            }
          }}
          rows={2}
          placeholder={t('aiPlaceholder', lang)}
          className="max-h-28 min-h-[38px] flex-1 resize-none bg-transparent px-2 py-2 text-[12px] outline-none"
        />
        <button
          onClick={sendChat}
          disabled={busy || !input.trim()}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-white hover:bg-primary/90 disabled:opacity-40"
          title={t('aiSend', lang)}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </div>
    </div>
  )
}

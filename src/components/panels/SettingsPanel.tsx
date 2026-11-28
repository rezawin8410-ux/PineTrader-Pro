'use client'

// Settings — language, theme, notifications, PWA install, Telegram/Webhook integrations, about
import { useEffect, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  Languages,
  BellRing,
  Download,
  Info,
  Smartphone,
  Send,
  Webhook,
  Moon,
  Sun,
  Loader2,
  CheckCircle2,
  XCircle,
  Sparkles,
  Cpu,
  PlugZap,
} from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function SettingsPanel() {
  const lang = useApp((s) => s.lang)
  const setLang = useApp((s) => s.setLang)
  const theme = useApp((s) => s.theme)
  const setTheme = useApp((s) => s.setTheme)
  const [notifState, setNotifState] = useState<NotificationPermission>('default')
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [swReady, setSwReady] = useState(false)

  // integration settings
  const [botToken, setBotToken] = useState('')
  const [chatId, setChatId] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState<'telegram' | 'webhook' | null>(null)
  const [loaded, setLoaded] = useState(false)

  // AI provider settings
  const [aiMode, setAiMode] = useState<'builtin' | 'custom'>('builtin')
  const [aiBaseUrl, setAiBaseUrl] = useState('')
  const [aiApiKey, setAiApiKey] = useState('')
  const [aiModel, setAiModel] = useState('')
  const [testingAi, setTestingAi] = useState(false)

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallEvent(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((r) => setSwReady(!!r))
    }
    const id = setTimeout(() => {
      if (typeof Notification !== 'undefined') setNotifState(Notification.permission)
    }, 0)
    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      clearTimeout(id)
    }
  }, [])

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => r.json())
      .then((j) => {
        const d = j.data || {}
        setBotToken(d.telegramBotToken || '')
        setChatId(d.telegramChatId || '')
        setWebhookUrl(d.webhookUrl || '')
        // AI provider
        if (d.aiBaseUrl && d.aiModel) {
          setAiMode('custom')
          setAiBaseUrl(d.aiBaseUrl)
          setAiApiKey(d.aiApiKey || '') // masked (••••) — empty means "keep saved key"
          setAiModel(d.aiModel)
        }
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
  }, [])

  const saveSettings = async () => {
    setSaving(true)
    try {
      await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          telegramBotToken: botToken.trim(),
          telegramChatId: chatId.trim(),
          webhookUrl: webhookUrl.trim(),
          // builtin → clear custom provider keys; custom → save them (masked key = keep saved)
          aiBaseUrl: aiMode === 'custom' ? aiBaseUrl.trim() : '',
          aiApiKey: aiMode === 'custom' ? aiApiKey.trim() : '',
          aiModel: aiMode === 'custom' ? aiModel.trim() : '',
        }),
      })
      toast.success(aiMode === 'custom' ? t('aiProviderSaved', lang) : t('saved_settings', lang))
    } catch {
      toast.error(t('error', lang))
    } finally {
      setSaving(false)
    }
  }

  const testAi = async () => {
    setTestingAi(true)
    try {
      const res = await fetch('/api/settings/test-ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          baseUrl: aiBaseUrl.trim(),
          // masked key → send empty; endpoint falls back to the saved key
          apiKey: aiApiKey.includes('••••') ? '' : aiApiKey.trim(),
          model: aiModel.trim(),
        }),
      })
      const j = await res.json()
      if (j.ok) {
        toast.success(`${t('aiTestOk', lang)} — ${j.data.model} (${j.data.latencyMs}ms)`)
      } else {
        toast.error(`${t('aiTestFail', lang)}${j.detail ? ` — ${j.detail}` : ''}`)
      }
    } catch {
      toast.error(t('aiTestFail', lang))
    } finally {
      setTestingAi(false)
    }
  }

  const testNotify = async (channel: 'telegram' | 'webhook') => {
    setTesting(channel)
    try {
      const res = await fetch('/api/settings/test-notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel, telegramBotToken: botToken, telegramChatId: chatId, webhookUrl }),
      })
      const j = await res.json()
      if (res.ok && (j.data?.telegram === true || j.data?.webhook === true)) {
        toast.success(t('testOk', lang))
      } else {
        toast.error(`${t('testFail', lang)}${j.data?.telegramDetail || j.data?.webhookDetail ? ` — ${j.data.telegramDetail || j.data.webhookDetail}` : ''}`)
      }
    } catch {
      toast.error(t('testFail', lang))
    } finally {
      setTesting(null)
    }
  }

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') return
    const res = await Notification.requestPermission()
    setNotifState(res)
    if (res === 'granted') {
      new Notification('PineTrader Pro', {
        body: lang === 'fa' ? 'اعلان‌ها فعال شد — هشدارها از این پس اطلاع می‌دهند' : 'Notifications enabled — alerts will notify you',
      })
    }
  }

  const install = async () => {
    if (installEvent) {
      await installEvent.prompt()
      const choice = await installEvent.userChoice
      if (choice.outcome === 'accepted') setInstallEvent(null)
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3">
      {/* language */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold">
          <Languages className="h-4 w-4 text-primary" />
          {t('language', lang)}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['fa', t('persian', lang), 'فارسی / RTL'],
              ['en', t('english', lang), 'English / LTR'],
            ] as const
          ).map(([l, label, sub]) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className={cn(
                'flex flex-col items-start rounded-md p-2.5 transition-colors',
                lang === l ? 'bg-primary text-white' : 'bg-secondary/60 hover:bg-secondary'
              )}
            >
              <span className="text-xs font-semibold">{label}</span>
              <span className={cn('text-[10px]', lang === l ? 'text-white/70' : 'text-muted-foreground')} dir="ltr">
                {sub}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* theme */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold">
          {theme === 'dark' ? <Moon className="h-4 w-4 text-primary" /> : <Sun className="h-4 w-4 text-primary" />}
          {t('theme', lang)}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['dark', t('dark', lang)],
              ['light', t('light', lang)],
            ] as const
          ).map(([th, label]) => (
            <button
              key={th}
              onClick={() => setTheme(th)}
              className={cn(
                'flex items-center gap-2 rounded-md p-2.5 transition-colors',
                theme === th ? 'bg-primary text-white' : 'bg-secondary/60 hover:bg-secondary'
              )}
            >
              <span
                className="h-5 w-8 shrink-0 rounded border border-border"
                style={{ background: th === 'dark' ? 'linear-gradient(135deg,#131722 60%,#26a69a)' : 'linear-gradient(135deg,#ffffff 60%,#2962ff)' }}
              />
              <span className="text-xs font-semibold">{label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* PWA install */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold">
          <Smartphone className="h-4 w-4 text-primary" />
          {t('installApp', lang)} (PWA)
        </h3>
        {installEvent ? (
          <button
            onClick={install}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-green-600 py-2.5 text-xs font-semibold text-white hover:bg-green-600/90"
          >
            <Download className="h-4 w-4" />
            {lang === 'fa' ? 'نصب اپ روی گوشی' : 'Install app on device'}
          </button>
        ) : (
          <div className="rounded-md bg-secondary/60 p-2.5">
            <p className="text-[11px] leading-5 text-muted-foreground">
              {swReady
                ? t('installHint', lang)
                : lang === 'fa'
                  ? 'سرویس‌ورکر در حال آماده‌سازی است — صفحه را دوباره باز کنید.'
                  : 'Service worker is initializing — reload the page.'}
            </p>
          </div>
        )}
        <p className="mt-2 text-[10px] leading-4 text-muted-foreground">
          {lang === 'fa'
            ? 'بعد از نصب، اپ مستقل مثل یک اپ اندروید واقعی اجرا می‌شود (بدون نوار مرورگر) و آیکون آن روی هوم‌اسکرین قرار می‌گیرد.'
            : 'After installing, the app runs standalone like a native Android app (no browser bar) with a home-screen icon.'}
        </p>
      </section>

      {/* notifications */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold">
          <BellRing className="h-4 w-4 text-primary" />
          {t('notifications', lang)}
        </h3>
        {notifState === 'granted' ? (
          <p className="flex items-center gap-2 rounded-md bg-green-500/10 p-2.5 text-[11px] font-medium text-green-400">
            <BellRing className="h-4 w-4" />
            {t('notificationsOn', lang)}
          </p>
        ) : (
          <button
            onClick={enableNotifications}
            className="w-full rounded-md bg-primary py-2.5 text-xs font-semibold text-white hover:bg-primary/90"
          >
            {t('enableNotifications', lang)}
          </button>
        )}
      </section>

      {/* AI provider & model */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold">
          <Sparkles className="h-4 w-4 text-violet-400" />
          {t('aiProvider', lang)}
        </h3>
        <p className="mb-3 text-[10px] leading-4 text-muted-foreground">{t('aiProviderHint', lang)}</p>

        <div className="mb-3 grid grid-cols-2 gap-2">
          <button
            onClick={() => setAiMode('builtin')}
            className={cn(
              'flex items-center gap-2 rounded-md p-2.5 transition-colors',
              aiMode === 'builtin' ? 'bg-primary text-white' : 'bg-secondary/60 hover:bg-secondary'
            )}
          >
            <Cpu className="h-4 w-4 shrink-0" />
            <span className="text-xs font-semibold">{t('aiBuiltin', lang)}</span>
          </button>
          <button
            onClick={() => setAiMode('custom')}
            className={cn(
              'flex items-center gap-2 rounded-md p-2.5 transition-colors',
              aiMode === 'custom' ? 'bg-primary text-white' : 'bg-secondary/60 hover:bg-secondary'
            )}
          >
            <PlugZap className="h-4 w-4 shrink-0" />
            <span className="text-xs font-semibold">{t('aiCustom', lang)}</span>
          </button>
        </div>

        {aiMode === 'custom' && (
          <div className="flex flex-col gap-2 rounded-md border border-violet-500/30 bg-violet-500/5 p-2.5">
            <p className="mb-0.5 text-[10px] font-semibold text-muted-foreground">{t('aiPreset', lang)}</p>
            <div className="flex flex-wrap gap-1.5" dir="ltr">
              {(
                [
                  ['OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini'],
                  ['OpenRouter', 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini'],
                  ['Groq', 'https://api.groq.com/openai/v1', 'llama-3.3-70b-versatile'],
                  ['DeepSeek', 'https://api.deepseek.com/v1', 'deepseek-chat'],
                  ['Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-2.0-flash'],
                  ['Ollama', 'http://localhost:11434/v1', 'llama3'],
                ] as [string, string, string][]
              ).map(([label, url, model]) => (
                <button
                  key={label}
                  onClick={() => {
                    setAiBaseUrl(url)
                    setAiModel(model)
                  }}
                  className="rounded bg-secondary px-2 py-1 text-[10px] font-bold hover:bg-secondary/70"
                  dir="ltr"
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="mt-1 block">
              <span className="mb-1 block text-[10px] text-muted-foreground">{t('aiBaseUrl', lang)}</span>
              <input
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="w-full rounded bg-secondary px-2 py-1.5 text-xs outline-none"
                dir="ltr"
                disabled={!loaded}
              />
              <span className="mt-0.5 block text-[9px] text-muted-foreground">{t('aiBaseUrlHint', lang)}</span>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] text-muted-foreground">{t('aiApiKey', lang)}</span>
              <input
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                placeholder="sk-…"
                className="w-full rounded bg-secondary px-2 py-1.5 text-xs outline-none"
                dir="ltr"
                disabled={!loaded}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] text-muted-foreground">{t('aiModel', lang)}</span>
              <input
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="gpt-4o-mini"
                className="w-full rounded bg-secondary px-2 py-1.5 text-xs outline-none"
                dir="ltr"
                disabled={!loaded}
              />
              <span className="mt-0.5 block text-[9px] text-muted-foreground">{t('aiModelHint', lang)}</span>
            </label>

            <button
              onClick={testAi}
              disabled={testingAi || !aiBaseUrl.trim() || !aiModel.trim()}
              className="mt-1 flex items-center gap-1.5 rounded bg-violet-600 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              {testingAi ? <Loader2 className="h-3 w-3 animate-spin" /> : <PlugZap className="h-3 w-3" />}
              {t('aiTestConn', lang)}
            </button>
          </div>
        )}

        <p className="mt-2 text-[9px] leading-4 text-muted-foreground">
          {aiMode === 'custom'
            ? lang === 'fa'
              ? 'با زدن «ذخیره»، پروایدر اعمال می‌شود و همه امکانات AI (ساخت، فیکس، تحلیل) از سرویس شما استفاده می‌کنند.'
              : 'Press Save to activate — every AI feature (build, fix, analyse) will use your provider.'
            : t('aiProviderHint', lang)}
        </p>

        <button
          onClick={saveSettings}
          disabled={saving}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {t('save', lang)}
        </button>
      </section>

      {/* integrations: telegram + webhook */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-1 flex items-center gap-2 text-xs font-bold">
          <Send className="h-4 w-4 text-sky-400" />
          {t('integrations', lang)}
        </h3>
        <p className="mb-3 text-[10px] text-muted-foreground">{t('configBoth', lang)}</p>

        <div className="flex flex-col gap-2">
          {/* telegram */}
          <div className="rounded-md border border-sky-500/30 bg-sky-500/5 p-2.5">
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-sky-400" dir="ltr">
              <Send className="h-3.5 w-3.5" /> Telegram
            </p>
            <label className="mb-1.5 block">
              <span className="mb-1 block text-[10px] text-muted-foreground">{t('botToken', lang)}</span>
              <input
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder="123456:AAH…"
                className="w-full rounded bg-secondary px-2 py-1.5 text-xs outline-none"
                dir="ltr"
                disabled={!loaded}
              />
            </label>
            <label className="mb-2 block">
              <span className="mb-1 block text-[10px] text-muted-foreground">{t('chatId', lang)}</span>
              <input
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="123456789"
                className="w-full rounded bg-secondary px-2 py-1.5 text-xs outline-none"
                dir="ltr"
                disabled={!loaded}
              />
            </label>
            <p className="mb-2 text-[10px] leading-4 text-muted-foreground">{t('telegramHint', lang)}</p>
            <button
              onClick={() => testNotify('telegram')}
              disabled={testing !== null}
              className="flex items-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              {testing === 'telegram' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
              {t('testSend', lang)}
            </button>
          </div>

          {/* webhook */}
          <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2.5">
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-emerald-400" dir="ltr">
              <Webhook className="h-3.5 w-3.5" /> Webhook
            </p>
            <label className="mb-2 block">
              <span className="mb-1 block text-[10px] text-muted-foreground">{t('webhookUrl', lang)}</span>
              <input
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.example.com/…"
                className="w-full rounded bg-secondary px-2 py-1.5 text-xs outline-none"
                dir="ltr"
                disabled={!loaded}
              />
            </label>
            <p className="mb-2 text-[10px] leading-4 text-muted-foreground">{t('webhookHint', lang)}</p>
            <button
              onClick={() => testNotify('webhook')}
              disabled={testing !== null}
              className="flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              {testing === 'webhook' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Webhook className="h-3 w-3" />}
              {t('testSend', lang)}
            </button>
          </div>

          <button
            onClick={saveSettings}
            disabled={saving}
            className="flex items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {t('save', lang)}
          </button>
        </div>
      </section>

      {/* about */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold">
          <Info className="h-4 w-4 text-primary" />
          {t('aboutEngine', lang)}
        </h3>
        <p className="text-[11px] leading-5 text-muted-foreground">{t('engineInfo', lang)}</p>
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[10px] text-muted-foreground sm:grid-cols-3" dir="ltr">
          {[
            'ta.sma/ema/rma/wma/hma',
            'ta.rsi/macd/stoch/cci/mfi',
            'ta.atr/tr/wpr/roc/sar/kc',
            'ta.dmi/supertrend/vwap',
            'ta.pivothigh/pivotlow',
            'request.security (MTF)',
            'plot/plotshape/hline/fill',
            'input.* params',
            'if/else/for/var',
            'user functions =>',
            'strategy backtest',
            'alertcondition/alert',
          ].map((f) => (
            <span key={f} className="rounded bg-secondary/60 px-1.5 py-1 font-mono">
              {f}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[10px] text-muted-foreground" dir="ltr">
          PineTrader Pro v2.0 · lightweight-charts v5 · Next.js 16 · Prisma/SQLite
        </p>
      </section>
    </div>
  )
}

'use client'

// Settings — language, notifications, PWA install, about
import { useEffect, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Languages, BellRing, Download, Info, Smartphone, Github } from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function SettingsPanel() {
  const lang = useApp((s) => s.lang)
  const setLang = useApp((s) => s.setLang)
  const [notifState, setNotifState] = useState<NotificationPermission>('default')
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [swReady, setSwReady] = useState(false)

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

      {/* about */}
      <section className="rounded-lg bg-card p-3">
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold">
          <Info className="h-4 w-4 text-primary" />
          {t('aboutEngine', lang)}
        </h3>
        <p className="text-[11px] leading-5 text-muted-foreground">{t('engineInfo', lang)}</p>
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[10px] text-muted-foreground sm:grid-cols-3" dir="ltr">
          {['ta.sma/ema/rma/wma/hma', 'ta.rsi/macd/stoch/atr/bb', 'ta.supertrend/vwap/linreg', 'plot/plotshape/hline', 'fill/bgcolor/barcolor', 'input.* params', 'if/else/for/var', 'user functions =>', 'strategy backtest', 'alertcondition/alert'].map((f) => (
            <span key={f} className="rounded bg-secondary/60 px-1.5 py-1 font-mono">
              {f}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[10px] text-muted-foreground" dir="ltr">
          PineTrader Pro v1.0 · lightweight-charts v5 · Next.js 16 · Prisma/SQLite
        </p>
      </section>
    </div>
  )
}

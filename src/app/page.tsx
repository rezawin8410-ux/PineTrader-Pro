'use client'

// PineTrader Pro — main shell with tab navigation
import { useEffect, useState } from 'react'
import { useApp, hydrateLang, type Tab } from '@/lib/store/app'
import { t } from '@/lib/i18n'
import { ChartPanel } from '@/components/chart/ChartPanel'
import { PineStudio } from '@/components/panels/PineStudio'
import { VisualBuilder } from '@/components/panels/VisualBuilder'
import { ScreenerPanel } from '@/components/panels/ScreenerPanel'
import { AlertsPanel } from '@/components/panels/AlertsPanel'
import { Watchlist } from '@/components/panels/Watchlist'
import { AIPanel } from '@/components/panels/AIPanel'
import { SettingsPanel } from '@/components/panels/SettingsPanel'
import { HelpSheet } from '@/components/HelpSheet'
import { installStaticShim } from '@/lib/static-shim'
import { cn } from '@/lib/utils'
import {
  CandlestickChart,
  Code2,
  Wand2,
  Bell,
  ListChecks,
  Settings,
  Radar,
  Sparkles,
  CandlestickChart as ChartIcon,
  CircleHelp,
} from 'lucide-react'

const TABS: { id: Tab; icon: React.ReactNode }[] = [
  { id: 'chart', icon: <CandlestickChart className="h-[18px] w-[18px]" /> },
  { id: 'studio', icon: <Code2 className="h-[18px] w-[18px]" /> },
  { id: 'builder', icon: <Wand2 className="h-[18px] w-[18px]" /> },
  { id: 'screener', icon: <Radar className="h-[18px] w-[18px]" /> },
  { id: 'watchlist', icon: <ListChecks className="h-[18px] w-[18px]" /> },
  { id: 'ai', icon: <Sparkles className="h-[18px] w-[18px]" /> },
  { id: 'alerts', icon: <Bell className="h-[18px] w-[18px]" /> },
  { id: 'settings', icon: <Settings className="h-[18px] w-[18px]" /> },
]

function SWRegister() {
  useEffect(() => {
    // static GitHub-Pages build: serve /api/* client-side (localStorage + direct Binance)
    installStaticShim()
    if ('serviceWorker' in navigator) {
      const bp = process.env.NEXT_PUBLIC_BASE_PATH || ''
      navigator.serviceWorker.register(`${bp}/sw.js`).catch(() => {})
    }
  }, [])
  return null
}

export default function Home() {
  const lang = useApp((s) => s.lang)
  const tab = useApp((s) => s.tab)
  const setTab = useApp((s) => s.setTab)
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    hydrateLang()
  }, [])

  const labels: Record<Tab, string> = {
    chart: t('navChart', lang),
    studio: t('navStudio', lang),
    builder: t('navBuilder', lang),
    screener: t('navScreener', lang),
    alerts: t('navAlerts', lang),
    watchlist: t('navWatchlist', lang),
    ai: t('navAi', lang),
    settings: t('navSettings', lang),
  }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background">
      <SWRegister />

      {/* top bar */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary">
            <ChartIcon className="h-4 w-4 text-white" />
          </span>
          <div className="leading-none">
            <p className="text-sm font-extrabold tracking-tight" dir="ltr">
              PineTrader <span className="text-primary">Pro</span>
            </p>
            <p className="mt-0.5 text-[9px] text-muted-foreground">{t('tagline', lang)}</p>
          </div>
        </div>
        <nav className="ms-auto hidden items-center gap-1 md:flex">
          {TABS.map((tb) => (
            <button
              key={tb.id}
              onClick={() => setTab(tb.id)}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors',
                tab === tb.id ? 'bg-primary text-white' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {tb.icon}
              {labels[tb.id]}
            </button>
          ))}
        </nav>
        <button
          onClick={() => setHelpOpen(true)}
          title={t('help', lang)}
          className="ms-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground md:ms-1"
        >
          <CircleHelp className="h-[18px] w-[18px]" />
        </button>
      </header>

      <HelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* content */}
      <main className="min-h-0 flex-1 overflow-hidden">
        <div className={cn('h-full', tab === 'chart' ? 'block' : 'hidden')}>
          <ChartPanel />
        </div>
        {tab === 'studio' && (
          <div className="h-full">
            <PineStudio />
          </div>
        )}
        {tab === 'builder' && (
          <div className="h-full">
            <VisualBuilder />
          </div>
        )}
        {tab === 'screener' && (
          <div className="h-full">
            <ScreenerPanel />
          </div>
        )}
        {tab === 'watchlist' && (
          <div className="h-full">
            <Watchlist />
          </div>
        )}
        {tab === 'ai' && (
          <div className="h-full">
            <AIPanel />
          </div>
        )}
        {tab === 'alerts' && (
          <div className="h-full">
            <AlertsPanel />
          </div>
        )}
        {tab === 'settings' && (
          <div className="h-full">
            <SettingsPanel />
          </div>
        )}
      </main>

      {/* bottom nav (mobile) — all 8 tabs shrink-to-fit, never clipped off-screen */}
      <nav className="safe-bottom grid h-14 shrink-0 grid-cols-8 border-t border-border bg-card md:hidden">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={cn(
              'flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 transition-colors',
              tab === tb.id ? 'text-primary' : 'text-muted-foreground'
            )}
          >
            {tb.icon}
            <span className="w-full truncate text-center text-[8px] font-medium leading-none">{labels[tb.id]}</span>
            <span
              className={cn('h-0.5 w-4 rounded-full transition-colors', tab === tb.id ? 'bg-primary' : 'bg-transparent')}
            />
          </button>
        ))}
      </nav>
    </div>
  )
}

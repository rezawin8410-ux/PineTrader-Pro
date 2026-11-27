// Global app store (zustand)
'use client'

import { create } from 'zustand'
import { Lang } from '@/lib/i18n'
import type { RunResult } from '@/lib/pine/types'

export type Tab = 'chart' | 'studio' | 'builder' | 'screener' | 'alerts' | 'watchlist' | 'settings'
export type ChartType = 'candles' | 'heikin' | 'line' | 'area'
export type Theme = 'dark' | 'light'

export interface ActiveIndicator {
  uid: string
  name: string
  code: string
  params: Record<number, number | boolean | string>
  result: RunResult | null
}

interface AppState {
  lang: Lang
  theme: Theme
  tab: Tab
  symbol: string
  interval: string
  chartType: ChartType
  // secondary symbol drawn over the price chart (empty = off)
  overlaySymbol: string
  // active indicators on the chart
  indicators: ActiveIndicator[]
  // currently edited script in studio
  studioScriptId: string | null
  setLang: (l: Lang) => void
  setTheme: (t: Theme) => void
  setTab: (t: Tab) => void
  setSymbol: (s: string) => void
  setInterval: (i: string) => void
  setChartType: (c: ChartType) => void
  setOverlaySymbol: (s: string) => void
  addIndicator: (name: string, code: string, params?: Record<number, number | boolean | string>) => void
  updateIndicatorParams: (uid: string, params: Record<number, number | boolean | string>) => void
  removeIndicator: (uid: string) => void
  setStudioScript: (id: string | null) => void
}

const localStorageLang = (): Lang => {
  if (typeof window === 'undefined') return 'fa'
  const saved = window.localStorage.getItem('pt-lang')
  return saved === 'en' ? 'en' : 'fa'
}

const localStorageTheme = (): Theme => {
  if (typeof window === 'undefined') return 'dark'
  return window.localStorage.getItem('pt-theme') === 'light' ? 'light' : 'dark'
}

function applyThemeDom(theme: Theme) {
  if (typeof window === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('light-theme', theme === 'light')
  root.classList.toggle('dark-theme', theme !== 'light')
}

export const useApp = create<AppState>((set) => ({
  lang: 'fa',
  theme: 'dark',
  tab: 'chart',
  symbol: 'BTCUSDT',
  interval: '1h',
  chartType: 'candles',
  overlaySymbol: '',
  indicators: [],
  studioScriptId: null,
  setLang: (l) => {
    set({ lang: l })
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('pt-lang', l)
      document.documentElement.dir = l === 'fa' ? 'rtl' : 'ltr'
      document.documentElement.lang = l
    }
  },
  setTheme: (t) => {
    set({ theme: t })
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('pt-theme', t)
      applyThemeDom(t)
    }
  },
  setTab: (t) => set({ tab: t }),
  setSymbol: (s) => set({ symbol: s }),
  setInterval: (i) => set({ interval: i }),
  setChartType: (c) => set({ chartType: c }),
  setOverlaySymbol: (s) => set({ overlaySymbol: s.toUpperCase() }),
  addIndicator: (name, code, params) =>
    set((st) => ({
      indicators: [
        ...st.indicators,
        { uid: `ind-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, code, params: params ?? {}, result: null },
      ],
    })),
  updateIndicatorParams: (uid, params) =>
    set((st) => ({
      indicators: st.indicators.map((i) => (i.uid === uid ? { ...i, params } : i)),
    })),
  removeIndicator: (uid) =>
    set((st) => ({ indicators: st.indicators.filter((i) => i.uid !== uid) })),
  setStudioScript: (id) => set({ studioScriptId: id }),
}))

// persisted lang/theme hydration (called once on mount)
export function hydrateLang() {
  const l = localStorageLang()
  useApp.getState().setLang(l)
  const t = localStorageTheme()
  useApp.getState().setTheme(t)
}

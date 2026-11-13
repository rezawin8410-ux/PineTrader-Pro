// Global app store (zustand)
'use client'

import { create } from 'zustand'
import { Lang } from '@/lib/i18n'
import type { RunResult } from '@/lib/pine/types'

export type Tab = 'chart' | 'studio' | 'builder' | 'alerts' | 'watchlist' | 'settings'

export interface ActiveIndicator {
  uid: string
  name: string
  code: string
  params: Record<number, number | boolean | string>
  result: RunResult | null
}

interface AppState {
  lang: Lang
  tab: Tab
  symbol: string
  interval: string
  // active indicators on the chart
  indicators: ActiveIndicator[]
  // currently edited script in studio
  studioScriptId: string | null
  setLang: (l: Lang) => void
  setTab: (t: Tab) => void
  setSymbol: (s: string) => void
  setInterval: (i: string) => void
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

export const useApp = create<AppState>((set) => ({
  lang: 'fa',
  tab: 'chart',
  symbol: 'BTCUSDT',
  interval: '1h',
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
  setTab: (t) => set({ tab: t }),
  setSymbol: (s) => set({ symbol: s }),
  setInterval: (i) => set({ interval: i }),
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

// persisted lang hydration (called once on mount)
export function hydrateLang() {
  const l = localStorageLang()
  useApp.getState().setLang(l)
}

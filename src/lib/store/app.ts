// Global app store (zustand)
'use client'

import { create } from 'zustand'
import { Lang } from '@/lib/i18n'
import type { RunResult } from '@/lib/pine/types'
import type { AiMsg } from '@/lib/ai'

export type Tab = 'chart' | 'studio' | 'builder' | 'screener' | 'alerts' | 'watchlist' | 'ai' | 'settings'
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
  // mirror of the studio editor code + last compile error (for the AI assistant)
  studioCode: string
  studioError: string | null
  // code handed from AI panel → studio (nonce forces effect trigger)
  aiStudioCode: { code: string; nonce: number } | null
  // AI assistant chat history — persisted so tab switches / reloads keep the conversation
  aiMsgs: AiMsg[]
  pushAiMsg: (m: AiMsg) => void
  clearAiMsgs: () => void
  setStudioCode: (c: string) => void
  setStudioError: (e: string | null) => void
  pushStudioCode: (c: string) => void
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
  studioCode: '',
  studioError: null,
  aiStudioCode: null,
  aiMsgs: [],
  setStudioCode: (c) => set({ studioCode: c }),
  setStudioError: (e) => set({ studioError: e }),
  pushStudioCode: (c) => set({ aiStudioCode: { code: c, nonce: Date.now() }, studioCode: c, tab: 'studio' }),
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
  pushAiMsg: (m) =>
    set((st) => {
      // keep the last 60 messages so localStorage never bloats
      const next = [...st.aiMsgs, m].slice(-60)
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('pt-ai-chat', JSON.stringify(next))
        } catch {}
      }
      return { aiMsgs: next }
    }),
  clearAiMsgs: () => {
    set({ aiMsgs: [] })
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('pt-ai-chat')
      } catch {}
    }
  },
}))

// persisted lang/theme + AI chat hydration (called once on mount)
export function hydrateLang() {
  const l = localStorageLang()
  useApp.getState().setLang(l)
  const t = localStorageTheme()
  useApp.getState().setTheme(t)
  // restore AI chat history across reloads
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('pt-ai-chat')
      if (saved) {
        const msgs = JSON.parse(saved)
        if (Array.isArray(msgs)) useApp.setState({ aiMsgs: msgs.slice(-60) })
      }
    } catch {}
  }
}

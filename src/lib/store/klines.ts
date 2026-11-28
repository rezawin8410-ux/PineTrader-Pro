'use client'

// Candle data hook: fetch + live polling with merge
import { useEffect, useRef, useState, useCallback } from 'react'
import type { Bar } from '@/lib/pine/types'

export interface KlinesResult {
  bars: Bar[]
  source: 'binance' | 'demo' | 'cache' | 'loading'
  error: string | null
}

const POLL_MS = 5000

export function useKlines(symbol: string, interval: string, limit = 500, live = true) {
  const [bars, setBars] = useState<Bar[]>([])
  const [source, setSource] = useState<'binance' | 'demo' | 'cache' | 'loading'>('loading')
  const [error, setError] = useState<string | null>(null)
  const reqId = useRef(0)
  const lastTime = useRef(0)
  const aliveRef = useRef(true)
  const sourceRef = useRef<'binance' | 'demo' | 'cache' | 'loading'>('loading')
  const loadRef = useRef<(isPoll: boolean) => Promise<void>>(async () => {})

  const parse = (rows: (string | number)[][]): Bar[] =>
    rows.map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: parseFloat(String(r[1])),
      high: parseFloat(String(r[2])),
      low: parseFloat(String(r[3])),
      close: parseFloat(String(r[4])),
      volume: parseFloat(String(r[5])),
    }))

  const load = useCallback(
    async (isPoll: boolean) => {
      const id = ++reqId.current
      try {
        const limitQ = isPoll ? Math.min(3, limit) : limit
        const res = await fetch(
          `/api/binance/klines?symbol=${symbol}&interval=${interval}&limit=${limitQ}`,
          { cache: 'no-store' }
        )
        const json = await res.json()
        if (id !== reqId.current || !aliveRef.current) return
        if (json.error) {
          setError(json.error)
          return
        }
        const newBars = parse(json.data || [])
        const nextSrc = json.source === 'demo' ? 'demo' : json.source === 'cache' ? 'cache' : 'binance'
        setSource(nextSrc)
        setError(null)
        if (isPoll) {
          // if the data source flipped (e.g. Binance ↔ demo fallback), never merge the
          // two incompatible price series — do a full reload of the new source instead
          const flipped =
            nextSrc !== 'cache' &&
            sourceRef.current !== 'cache' &&
            sourceRef.current !== 'loading' &&
            sourceRef.current !== nextSrc
          sourceRef.current = nextSrc
          if (flipped) {
            await loadRef.current(false)
            return
          }
          setBars((prev) => mergeBars(prev, newBars, lastTime))
        } else {
          lastTime.current = newBars.length ? newBars[newBars.length - 1].time : 0
          setBars(newBars)
        }
      } catch (e) {
        if (id === reqId.current && aliveRef.current) setError((e as Error).message)
      }
    },
    [symbol, interval, limit]
  )
  useEffect(() => {
    loadRef.current = load
  }, [load])

  // full reload on symbol/interval change
  useEffect(() => {
    aliveRef.current = true
    lastTime.current = 0
    sourceRef.current = 'loading'
    const t = setTimeout(() => {
      setBars([])
      setSource('loading')
      load(false)
    }, 0)
    return () => {
      aliveRef.current = false
      clearTimeout(t)
    }
  }, [symbol, interval, limit, load])

  // live polling
  useEffect(() => {
    if (!live) return
    const id = setInterval(() => {
      if (aliveRef.current) load(true)
    }, POLL_MS)
    return () => clearInterval(id)
  }, [live, load])

  return { bars, source, error, reload: () => load(false) }
}

function mergeBars(prev: Bar[], incoming: Bar[], lastTimeRef: { current: number }): Bar[] {
  if (incoming.length === 0) return prev
  const out = [...prev]
  for (const b of incoming) {
    const lastIdx = out.length - 1
    if (lastIdx >= 0 && out[lastIdx].time === b.time) {
      out[lastIdx] = b
    } else if (b.time > (out[lastIdx]?.time ?? 0)) {
      out.push(b)
      if (out.length > 1000) out.shift()
    }
  }
  lastTimeRef.current = out.length ? out[out.length - 1].time : 0
  return out
}

// quick formatting helpers
export function fmtPrice(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  const abs = Math.abs(v)
  const decimals = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 5 : 8
  return v.toLocaleString('en-US', { maximumFractionDigits: decimals })
}

export function fmtCompact(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—'
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(2) + 'B'
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(2) + 'M'
  if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(1) + 'K'
  return v.toFixed(2)
}

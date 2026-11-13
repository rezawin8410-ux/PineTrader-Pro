'use client'

// Main chart panel — TradingView-style chart with indicator panes, drawing tools, live data
import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
  type IPriceLine,
} from 'lightweight-charts'
import { useApp } from '@/lib/store/app'
import { useKlines, fmtPrice, fmtCompact } from '@/lib/store/klines'
import { runPineScript } from '@/lib/pine/engine'
import type { Bar, RunResult } from '@/lib/pine/types'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { IndicatorPicker } from '@/components/IndicatorPicker'
import {
  MousePointer2,
  TrendingUp,
  Minus,
  Square,
  Ruler,
  Eraser,
  Trash2,
  Layers,
  RefreshCw,
  X,
  Activity,
} from 'lucide-react'

type Tool = 'cursor' | 'trendline' | 'hline' | 'rect' | 'fib' | 'erase'

interface DrawingPoint {
  time: number
  price: number
}

interface Drawing {
  id: string
  tool: string
  points: DrawingPoint[]
  color: string
}

const DRAW_COLORS = ['#2962FF', '#F23645', '#26A69A', '#FF9800', '#FFFFFF', '#AB47BC']

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]

export function ChartPanel() {
  const lang = useApp((s) => s.lang)
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const setSymbol = useApp((s) => s.setSymbol)
  const setInterval = useApp((s) => s.setInterval)
  const indicators = useApp((s) => s.indicators)
  const removeIndicator = useApp((s) => s.removeIndicator)

  const { bars, source, reload } = useKlines(symbol, interval, 500)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [tool, setTool] = useState<Tool>('cursor')
  const [drawColor, setDrawColor] = useState(DRAW_COLORS[0])
  const [crosshairData, setCrosshairData] = useState<{ o: number; h: number; l: number; c: number; time: number } | null>(null)
  const [legendValues, setLegendValues] = useState<{ uid: string; name: string; values: (string | null)[] }[]>([])

  const containerRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null)
  const indSeriesRef = useRef<Map<string, ISeriesApi<any>[]>>(new Map())
  const markersRef = useRef<Map<string, ISeriesMarkersPluginApi<Time>>>(new Map())
  const priceLinesRef = useRef<IPriceLine[]>([])
  const tradesMarkersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const resultsRef = useRef<Map<string, RunResult>>(new Map())

  // drawings
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const pendingRef = useRef<{ tool: Tool; p1: DrawingPoint; p2: DrawingPoint } | null>(null)
  const barsRef = useRef<Bar[]>([])

  // run all active indicators (pure computation, memoized)
  const results = useMemo(() => {
    const map = new Map<string, RunResult>()
    if (bars.length === 0) return map
    for (const ind of indicators) {
      map.set(
        ind.uid,
        runPineScript(ind.code, bars, {
          symbol,
          timeFrame: interval,
          paramOverrides: ind.params,
        })
      )
    }
    return map
  }, [bars, indicators, symbol, interval])

  // keep a ref in sync for event handlers
  useEffect(() => {
    resultsRef.current = results
    barsRef.current = bars
  }, [results, bars])

  // ---------- chart init ----------
  useEffect(() => {
    if (!containerRef.current) return
    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#9598a1',
        fontSize: 11,
        panes: { separatorColor: '#2a2e39', separatorHoverColor: '#2962ff33' },
      },
      grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 8,
      },
      rightPriceScale: { borderColor: '#2a2e39', scaleMargins: { top: 0.1, bottom: 0.22 } },
      leftPriceScale: { visible: false },
    })
    chartRef.current = chart

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: '#26a69a',
      downColor: '#f23645',
      borderVisible: false,
      wickUpColor: '#26a69a',
      wickDownColor: '#f23645',
    })
    // expose for debugging (harmless in production)
    ;(window as unknown as Record<string, unknown>).__ptChart = chart
    ;(window as unknown as Record<string, unknown>).__ptCandles = candles
    candleRef.current = candles

    const vol = chart.addSeries(
      HistogramSeries,
      {
        priceFormat: { type: 'volume' },
        priceLineVisible: false,
        lastValueVisible: false,
        priceScaleId: 'vol',
      },
      0
    )
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } })
    volumeRef.current = vol

    // crosshair legend
    chart.subscribeCrosshairMove((param) => {
      const cs = candleRef.current
      if (!cs || !param.time) {
        setCrosshairData(null)
        return
      }
      const data = param.seriesData.get(cs) as { open: number; high: number; low: number; close: number } | undefined
      if (data) {
        setCrosshairData({
          o: data.open,
          h: data.high,
          l: data.low,
          c: data.close,
          time: param.time as number,
        })
      }
      // indicator values at crosshair
      const vals: { uid: string; name: string; values: (string | null)[] }[] = []
      for (const ind of useApp.getState().indicators) {
        const res = resultsRef.current.get(ind.uid)
        if (!res) continue
        const timeVal = param.time as number
        let idx = -1
        for (let i = barsRef.current.length - 1; i >= 0; i--) {
          if (barsRef.current[i].time === timeVal) {
            idx = i
            break
          }
        }
        if (idx < 0) continue
        vals.push({
          uid: ind.uid,
          name: res.meta.shortTitle || res.meta.title,
          values: res.plots.map((p) => {
            const v = p.data[idx]
            return v === null || v === undefined ? null : fmtPrice(v)
          }),
        })
      }
      setLegendValues(vals)
    })

    return () => {
      chart.remove()
      chartRef.current = null
      candleRef.current = null
      volumeRef.current = null
      indSeriesRef.current = new Map()
      markersRef.current = new Map()
      tradesMarkersRef.current = null
    }
  }, [])

  // ---------- feed candles + volume ----------
  useEffect(() => {
    const cs = candleRef.current
    const vol = volumeRef.current
    if (!cs || !vol || bars.length === 0) return
    const candleData = bars.map((b) => ({
      time: b.time as UTCTimestamp,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    }))
    const volData = bars.map((b) => ({
      time: b.time as UTCTimestamp,
      value: b.volume,
      color: b.close >= b.open ? 'rgba(38,166,154,0.45)' : 'rgba(242,54,69,0.45)',
    }))
    cs.setData(candleData)
    vol.setData(volData)
  }, [bars])

  // fit content when symbol/interval changes
  useEffect(() => {
    if (!chartRef.current || bars.length === 0) return
    chartRef.current.timeScale().fitContent()
  }, [symbol, interval])

  // ---------- run indicators & rebuild series ----------
  const clearIndicatorSeries = useCallback(() => {
    const chart = chartRef.current
    if (!chart) return
    for (const [, seriesArr] of indSeriesRef.current) {
      for (const s of seriesArr) {
        try {
          chart.removeSeries(s)
        } catch {
          /* pane removed */
        }
      }
    }
    indSeriesRef.current = new Map()
    for (const [, m] of markersRef.current) {
      m.setMarkers([])
    }
    markersRef.current = new Map()
    for (const pl of priceLinesRef.current) {
      try {
        candleRef.current?.removePriceLine(pl)
      } catch {}
    }
    priceLinesRef.current = []
    if (tradesMarkersRef.current) {
      tradesMarkersRef.current.setMarkers([])
      tradesMarkersRef.current = null
    }
    // remove panes beyond 0
    try {
      const paneCount = chart.panes().length
      for (let i = paneCount - 1; i >= 1; i--) chart.removePane(i)
    } catch {}
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    const candles = candleRef.current
    if (!chart || !candles || bars.length === 0) return

    clearIndicatorSeries()

    let paneIdx = 1
    const allMarkers: SeriesMarker<Time>[] = []

    for (const ind of indicators) {
      const res = results.get(ind.uid)
      if (!res || !res.ok) continue

      const seriesArr: ISeriesApi<any>[] = []
      const paneBase = res.meta.overlay || res.meta.kind === 'strategy' ? 0 : paneIdx++

      // plots
      for (const plot of res.plots) {
        const pane = plot.overlay ? 0 : paneBase
        if (pane > 0 && paneIdx === paneBase && pane === paneBase) {
          // ensure pane exists — addSeries creates it lazily
        }
        const colors = plot.colorData
        if (plot.style === 'histogram' || plot.style === 'columns') {
          const s = chart.addSeries(
            HistogramSeries,
            {
              color: plot.color || '#2962ff',
              priceLineVisible: false,
              lastValueVisible: false,
              base: plot.histbase,
            },
            pane
          )
          s.setData(
            bars.map((b, i) => ({
              time: b.time as UTCTimestamp,
              value: plot.data[i] ?? 0,
              color: colors?.[i] || plot.color || '#2962ff',
            }))
          )
          seriesArr.push(s)
        } else if (plot.style === 'area') {
          const s = chart.addSeries(
            LineSeries,
            {
              color: plot.color || '#2962ff',
              lineWidth: Math.max(1, Math.min(3, plot.lineWidth as 1 | 2 | 3 | 4)) as 1 | 2 | 3 | 4,
              priceLineVisible: false,
            },
            pane
          )
          s.setData(
            bars.map((b, i) => ({ time: b.time as UTCTimestamp, value: plot.data[i] ?? NaN })).filter((d) => !Number.isNaN(d.value))
          )
          seriesArr.push(s)
        } else {
          const s = chart.addSeries(
            LineSeries,
            {
              color: plot.color || '#2962ff',
              lineWidth: Math.max(1, Math.min(3, plot.lineWidth as 1 | 2 | 3 | 4)) as 1 | 2 | 3 | 4,
              priceLineVisible: false,
              lastValueVisible: true,
            },
            pane
          )
          s.setData(
            bars
              .map((b, i) => ({ time: b.time as UTCTimestamp, value: plot.data[i] ?? NaN }))
              .filter((d) => !Number.isNaN(d.value))
          )
          seriesArr.push(s)
        }
      }

      // hlines (attach as price lines to first series of the pane)
      for (const hl of res.hlines) {
        const target = hl.overlay ? candles : seriesArr[0]
        if (!target) continue
        try {
          const pl = (target as ISeriesApi<'Line'>).createPriceLine({
            price: hl.price,
            color: hl.color,
            lineWidth: 1,
            lineStyle:
              hl.style === 'dashed' ? LineStyle.Dashed : hl.style === 'dotted' ? LineStyle.Dotted : LineStyle.Solid,
            axisLabelVisible: true,
            title: hl.title,
          })
          priceLinesRef.current.push(pl)
        } catch {}
      }

      // shapes → markers
      for (const shape of res.shapes) {
        const sizeMap: Record<string, number> = { tiny: 0.5, s: 0.7, small: 0.9, normal: 1.4, large: 2, huge: 3 }
        for (const mk of shape.markers) {
          const bar = bars[mk.index]
          if (!bar) continue
          const shapeStr = mk.shape.startsWith('triangleup') || mk.shape === 'labelup' || mk.shape === 'arrowup'
            ? 'arrowUp'
            : mk.shape.startsWith('triangledown') || mk.shape === 'labeldown' || mk.shape === 'arrowdown'
              ? 'arrowDown'
              : mk.shape === 'square'
                ? 'square'
                : mk.shape === 'cross' || mk.shape === 'xcross'
                  ? 'square'
                  : 'circle'
          allMarkers.push({
            time: bar.time as UTCTimestamp,
            position: mk.position === 'aboveBar' ? 'aboveBar' : 'belowBar',
            color: mk.color,
            shape: shapeStr as SeriesMarker<Time>['shape'],
            size: sizeMap[mk.size] ?? 8,
            text: mk.text || undefined,
          })
        }
      }

      // strategy trades → markers + entry lines
      if (res.strategy) {
        for (const tr of res.strategy.trades) {
          allMarkers.push({
            time: tr.entryTime as UTCTimestamp,
            position: tr.side === 'long' ? 'belowBar' : 'aboveBar',
            color: tr.side === 'long' ? '#26a69a' : '#f23645',
            shape: tr.side === 'long' ? 'arrowUp' : 'arrowDown',
            size: 1.1,
          })
          allMarkers.push({
            time: tr.exitTime as UTCTimestamp,
            position: tr.side === 'long' ? 'aboveBar' : 'belowBar',
            color: tr.pnlQuote > 0 ? '#26a69a' : '#f23645',
            shape: 'circle',
            size: 0.9,
            text: `${tr.pnlPct > 0 ? '+' : ''}${tr.pnlPct.toFixed(1)}%`,
          })
        }
      }

      indSeriesRef.current.set(ind.uid, seriesArr)
    }

    // apply markers once
    if (allMarkers.length) {
      allMarkers.sort((a, b) => (a.time as number) - (b.time as number))
      const plugin = createSeriesMarkers(candles, allMarkers)
      tradesMarkersRef.current = plugin
      markersRef.current.set('main', plugin)
    }
  }, [bars, indicators, results, symbol, interval, clearIndicatorSeries])

  // ---------- load drawings ----------
  useEffect(() => {
    if (!symbol) return
    fetch(`/api/drawings?symbol=${symbol}&interval=${interval}`)
      .then((r) => r.json())
      .then((j) => {
        const ds = (j.data || []).map((d: { id: string; tool: string; points: string; color: string }) => ({
          id: d.id,
          tool: d.tool,
          points: JSON.parse(d.points),
          color: d.color,
        }))
        setDrawings(ds)
      })
      .catch(() => {})
  }, [symbol, interval])

  // ---------- drawing overlay ----------
  const toCoords = useCallback((p: DrawingPoint): { x: number; y: number } | null => {
    const chart = chartRef.current
    const cs = candleRef.current
    if (!chart || !cs) return null
    const x = chart.timeScale().timeToCoordinate(p.time as Time)
    const y = cs.priceToCoordinate(p.price)
    if (x === null || y === null) return null
    return { x, y }
  }, [])

  const fromCoords = useCallback((x: number, y: number): DrawingPoint | null => {
    const chart = chartRef.current
    const cs = candleRef.current
    if (!chart || !cs) return null
    const time = chart.timeScale().coordinateToTime(x)
    const price = cs.coordinateToPrice(y)
    if (time === null || price === null) return null
    return { time: time as number, price: price as number }
  }, [])

  const redrawCanvas = useCallback(() => {
    const canvas = overlayRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
      canvas.width = rect.width * dpr
      canvas.height = rect.height * dpr
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.save()
    ctx.scale(dpr, dpr)

    const drawSeg = (p1: DrawingPoint, p2: DrawingPoint, color: string, width = 1.5) => {
      const a = toCoords(p1)
      const b = toCoords(p2)
      if (!a || !b) return
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }

    for (const d of drawings) {
      ctx.setLineDash([])
      if (d.tool === 'trendline' && d.points.length === 2) {
        // extend as ray
        const a = toCoords(d.points[0])
        const b = toCoords(d.points[1])
        if (a && b) {
          const dx = b.x - a.x
          const dy = b.y - a.y
          const len = Math.hypot(dx, dy) || 1
          const ext = { x: b.x + (dx / len) * 2000, y: b.y + (dy / len) * 2000 }
          ctx.strokeStyle = d.color
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(ext.x, ext.y)
          ctx.stroke()
        }
      } else if (d.tool === 'hline' && d.points.length >= 1) {
        const a = toCoords({ time: d.points[0].time, price: d.points[0].price })
        if (a) {
          ctx.strokeStyle = d.color
          ctx.lineWidth = 1
          ctx.setLineDash([6, 4])
          ctx.beginPath()
          ctx.moveTo(0, a.y)
          ctx.lineTo(rect.width, a.y)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.fillStyle = d.color
          ctx.font = '10px monospace'
          ctx.fillText(fmtPrice(d.points[0].price), 6, a.y - 4)
        }
      } else if (d.tool === 'rect' && d.points.length === 2) {
        const a = toCoords(d.points[0])
        const b = toCoords(d.points[1])
        if (a && b) {
          ctx.strokeStyle = d.color
          ctx.fillStyle = d.color + '22'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
          ctx.fill()
          ctx.stroke()
        }
      } else if (d.tool === 'fib' && d.points.length === 2) {
        const a = toCoords(d.points[0])
        const b = toCoords(d.points[1])
        if (a && b) {
          const p1 = d.points[0].price
          const p2 = d.points[1].price
          const diff = p2 - p1
          const colors = ['#787b86', '#f23645', '#ff9800', '#4caf50', '#26a69a', '#2962ff', '#787b86']
          for (let i = 0; i < FIB_LEVELS.length; i++) {
            const lvl = FIB_LEVELS[i]
            const price = p1 + diff * lvl
            const y = candleRef.current?.priceToCoordinate(price)
            if (y === null || y === undefined) continue
            ctx.strokeStyle = colors[i]
            ctx.globalAlpha = 0.85
            ctx.setLineDash([4, 4])
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(Math.min(a.x, b.x), y)
            ctx.lineTo(Math.max(a.x, b.x) + 80, y)
            ctx.stroke()
            ctx.setLineDash([])
            ctx.globalAlpha = 1
            ctx.fillStyle = colors[i]
            ctx.font = '10px monospace'
            ctx.fillText(`${(lvl * 100).toFixed(1)}% ${fmtPrice(price)}`, Math.min(a.x, b.x) + 2, y - 4)
          }
        }
      }
    }

    // pending preview
    const pending = pendingRef.current
    if (pending) {
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = drawColor
      ctx.lineWidth = 1.5
      if (pending.tool === 'hline') {
        const a = toCoords(pending.p1)
        if (a) {
          ctx.beginPath()
          ctx.moveTo(0, a.y)
          ctx.lineTo(rect.width, a.y)
          ctx.stroke()
        }
      } else if (pending.tool === 'fib') {
        const p1 = pending.p1.price
        const p2 = pending.p2.price
        const diff = p2 - p1
        for (const lvl of FIB_LEVELS) {
          const price = p1 + diff * lvl
          const y = candleRef.current?.priceToCoordinate(price)
          if (y === null || y === undefined) continue
          ctx.beginPath()
          ctx.moveTo(pending.p1 ? toCoords(pending.p1)?.x ?? 0 : 0, y)
          ctx.lineTo(toCoords(pending.p2)?.x ?? rect.width, y)
          ctx.stroke()
        }
      } else {
        const a = toCoords(pending.p1)
        const b = toCoords(pending.p2)
        if (a && b) {
          if (pending.tool === 'rect') {
            ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
          } else {
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
      }
      ctx.setLineDash([])
    }
    ctx.restore()
  }, [drawings, drawColor, toCoords])

  // redraw on relevant changes + during data updates
  useEffect(() => {
    redrawCanvas()
  }, [redrawCanvas, bars, crosshairData])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const handler = () => redrawCanvas()
    chart.timeScale().subscribeVisibleTimeRangeChange(handler)
    const id = window.setInterval(handler, 250)
    return () => {
      try {
        chart.timeScale().unsubscribeVisibleTimeRangeChange(handler)
      } catch {}
      window.clearInterval(id)
    }
  }, [redrawCanvas])

  // pointer handlers
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'cursor') return
    const rect = overlayRef.current!.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const pt = fromCoords(x, y)
    if (!pt) return

    if (tool === 'erase') {
      // find nearest drawing point within 24px
      let best: string | null = null
      let bestDist = 24
      for (const d of drawings) {
        for (const p of d.points) {
          const c = toCoords(p)
          if (!c) continue
          const dist = Math.hypot(c.x - x, c.y - y)
          if (dist < bestDist) {
            bestDist = dist
            best = d.id
          }
        }
      }
      if (best) {
        fetch(`/api/drawings?id=${best}`, { method: 'DELETE' }).then(() => {
          setDrawings((ds) => ds.filter((d) => d.id !== best))
        })
      }
      return
    }

    if (tool === 'hline') {
      const drawing: Drawing = {
        id: `local-${Date.now()}`,
        tool: 'hline',
        points: [pt],
        color: drawColor,
      }
      setDrawings((ds) => [...ds, drawing])
      fetch('/api/drawings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ symbol, interval, tool: 'hline', points: [pt], color: drawColor }),
      })
        .then((r) => r.json())
        .then((j) => {
          if (j.data?.id) {
            setDrawings((ds) =>
              ds.map((d) => (d.id === drawing.id ? { ...d, id: j.data.id } : d))
            )
          }
        })
      return
    }

    pendingRef.current = { tool, p1: pt, p2: pt }
    ;(e.target as HTMLCanvasElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pending = pendingRef.current
    if (!pending) return
    const rect = overlayRef.current!.getBoundingClientRect()
    const pt = fromCoords(e.clientX - rect.left, e.clientY - rect.top)
    if (!pt) return
    pending.p2 = pt
    redrawCanvas()
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pending = pendingRef.current
    if (!pending) return
    const rect = overlayRef.current!.getBoundingClientRect()
    const pt = fromCoords(e.clientX - rect.left, e.clientY - rect.top)
    pendingRef.current = null
    if (!pt) return
    const isSame = pending.p1.time === pt.time && Math.abs(pending.p1.price - pt.price) < 1e-12
    if (pending.tool !== 'hline' && isSame) return // discard tiny drags
    const drawing: Drawing = { id: `local-${Date.now()}`, tool: pending.tool, points: [pending.p1, pt], color: drawColor }
    setDrawings((ds) => [...ds, drawing])
    fetch('/api/drawings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ symbol, interval, tool: pending.tool, points: drawing.points, color: drawColor }),
    })
      .then((r) => r.json())
      .then((j) => {
        if (j.data?.id) {
          setDrawings((ds) => ds.map((d) => (d.id === drawing.id ? { ...d, id: j.data.id } : d)))
        }
      })
  }

  const clearAllDrawings = () => {
    fetch(`/api/drawings?all=1&symbol=${symbol}&interval=${interval}`, { method: 'DELETE' }).then(() =>
      setDrawings([])
    )
  }

  // last price for ticker
  const lastBar = bars.length ? bars[bars.length - 1] : null
  const prevBar = bars.length > 1 ? bars[bars.length - 2] : null
  const priceChange = lastBar && prevBar ? lastBar.close - prevBar.close : 0
  const priceChangePct = prevBar && prevBar.close !== 0 ? (priceChange / prevBar.close) * 100 : 0

  const tools: { id: Tool; icon: React.ReactNode; label: string }[] = [
    { id: 'cursor', icon: <MousePointer2 className="h-4 w-4" />, label: t('cursor', lang) },
    { id: 'trendline', icon: <TrendingUp className="h-4 w-4" />, label: t('trendline', lang) },
    { id: 'hline', icon: <Minus className="h-4 w-4" />, label: t('hline', lang) },
    { id: 'rect', icon: <Square className="h-4 w-4" />, label: t('rect', lang) },
    { id: 'fib', icon: <Ruler className="h-4 w-4" />, label: t('fib', lang) },
    { id: 'erase', icon: <Eraser className="h-4 w-4" />, label: t('erase', lang) },
  ]

  return (
    <div className="flex h-full flex-col gap-1.5 p-2">
      {/* header */}
      <div className="flex flex-wrap items-center gap-1.5">
        <IndicatorPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          currentSymbol={symbol}
          currentInterval={interval}
        />
        <button
          onClick={() => setPickerOpen(true)}
          className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-white hover:bg-primary/90"
        >
          <Layers className="h-3.5 w-3.5" />
          {t('addIndicator', lang)}
        </button>
        <div className="flex items-center gap-0.5 rounded-md bg-secondary p-0.5">
          {['1m', '5m', '15m', '1h', '4h', '1d', '1w'].map((tf) => (
            <button
              key={tf}
              onClick={() => setInterval(tf)}
              className={cn(
                'h-7 min-w-8 rounded px-1.5 text-[11px] font-medium transition-colors',
                interval === tf ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tf}
            </button>
          ))}
        </div>
        <button
          onClick={reload}
          className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-muted-foreground hover:text-foreground"
          aria-label="refresh"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
        {source === 'demo' && (
          <span className="rounded bg-yellow-500/15 px-2 py-1 text-[10px] font-medium text-yellow-500">
            {t('demoData', lang)}
          </span>
        )}
        {source === 'binance' && (
          <span className="flex items-center gap-1 rounded bg-green-500/10 px-2 py-1 text-[10px] font-medium text-green-500">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-500" />
            {t('live', lang)}
          </span>
        )}
      </div>

      {/* indicator chips */}
      {indicators.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {indicators.map((ind) => {
            const res = results.get(ind.uid)
            return (
              <span
                key={ind.uid}
                className="flex items-center gap-1.5 rounded-md bg-card px-2 py-1 text-[11px] font-medium"
              >
                <Activity className="h-3 w-3 text-primary" />
                {res?.ok ? res.meta.shortTitle || res.meta.title : ind.name}
                <button
                  onClick={() => removeIndicator(ind.uid)}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t('removeIndicator', lang)}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )
          })}
        </div>
      )}

      {/* symbol row */}
      <div className="flex items-center gap-3 rounded-lg bg-card px-3 py-2">
        <span className="text-sm font-bold tracking-wide" dir="ltr">
          {symbol.replace('USDT', '/USDT')}
        </span>
        {lastBar && (
          <>
            <span
              className="text-lg font-bold tabular-nums" dir="ltr"
              style={{ color: priceChange >= 0 ? '#26a69a' : '#f23645' }}
            >
              {fmtPrice(lastBar.close)}
            </span>
            <span
              className="text-xs font-medium tabular-nums" dir="ltr"
              style={{ color: priceChange >= 0 ? '#26a69a' : '#f23645' }}
            >
              {priceChange >= 0 ? '+' : ''}
              {fmtPrice(priceChange)} ({priceChangePct >= 0 ? '+' : ''}
              {priceChangePct.toFixed(2)}%)
            </span>
            <span className="hidden text-[11px] text-muted-foreground sm:inline" dir="ltr">
              H {fmtPrice(lastBar.high)} · L {fmtPrice(lastBar.low)} · V {fmtCompact(lastBar.volume)}
            </span>
          </>
        )}
        {legendValues.map((lv) => (
          <span key={lv.uid} className="hidden text-[11px] text-muted-foreground md:inline" dir="ltr">
            {lv.name}: {lv.values.filter((v) => v !== null).join(' / ')}
          </span>
        ))}
      </div>

      {/* chart area with toolbar */}
      <div className="relative flex min-h-0 flex-1 gap-1">
        {/* drawing toolbar */}
        <div className="flex flex-col gap-1 rounded-lg bg-card p-1">
          {tools.map((tl) => (
            <button
              key={tl.id}
              title={tl.label}
              onClick={() => setTool(tl.id)}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-md transition-colors',
                tool === tl.id
                  ? 'bg-primary text-white'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {tl.icon}
            </button>
          ))}
          <div className="my-0.5 h-px bg-border" />
          {drawColor !== undefined && (
            <div className="flex flex-col items-center gap-1 py-0.5">
              {DRAW_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setDrawColor(c)}
                  className={cn(
                    'h-3.5 w-3.5 rounded-full border',
                    drawColor === c ? 'border-white scale-110' : 'border-transparent'
                  )}
                  style={{ backgroundColor: c }}
                  aria-label={`color ${c}`}
                />
              ))}
            </div>
          )}
          <div className="my-0.5 h-px bg-border" />
          <button
            title={t('clearDrawings', lang)}
            onClick={clearAllDrawings}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* chart container */}
        <div className="relative min-w-0 flex-1 overflow-hidden rounded-lg bg-card">
          <div ref={containerRef} className="absolute inset-0" />
          <canvas
            ref={overlayRef}
            className={cn(
              'absolute inset-0 h-full w-full touch-none',
              tool === 'cursor' ? 'pointer-events-none' : 'cursor-crosshair'
            )}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
          {/* legend */}
          <div className="pointer-events-none absolute start-2 top-2 z-10 flex flex-col gap-0.5">
            {crosshairData && (
              <div className="flex gap-2 rounded bg-black/60 px-2 py-1 text-[10px] tabular-nums text-muted-foreground backdrop-blur-sm" dir="ltr">
                <span>O <span className="text-foreground">{fmtPrice(crosshairData.o)}</span></span>
                <span>H <span className="text-foreground">{fmtPrice(crosshairData.h)}</span></span>
                <span>L <span className="text-foreground">{fmtPrice(crosshairData.l)}</span></span>
                <span>C <span className="text-foreground">{fmtPrice(crosshairData.c)}</span></span>
              </div>
            )}
          </div>
          {bars.length === 0 && source === 'loading' && (
            <div className="absolute inset-0 flex items-center justify-center">
              <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

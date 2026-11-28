'use client'

// Main chart panel — TradingView-style chart with indicator panes, drawing tools, live data,
// candle types (Heikin Ashi / Line / Area), symbol overlay comparison, text/circle/measure tools and light theme.
import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  AreaSeries,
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
import { useApp, type ChartType, type Theme } from '@/lib/store/app'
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
  Type,
  Circle,
  Scaling,
  Eraser,
  Trash2,
  Layers,
  RefreshCw,
  X,
  Activity,
  Moon,
  Sun,
} from 'lucide-react'

type Tool = 'cursor' | 'trendline' | 'hline' | 'rect' | 'fib' | 'text' | 'circle' | 'measure' | 'erase'

interface DrawingPoint {
  time: number
  price: number
}

interface Drawing {
  id: string
  tool: string
  points: DrawingPoint[]
  color: string
  text?: string
}

const DRAW_COLORS = ['#2962FF', '#F23645', '#26A69A', '#FF9800', '#FFFFFF', '#AB47BC']

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]

const THEME_COLORS: Record<Theme, { bg: string; text: string; grid: string; border: string; paneSep: string }> = {
  dark: { bg: '#131722', text: '#9598a1', grid: '#1e222d', border: '#2a2e39', paneSep: '#2a2e39' },
  light: { bg: '#ffffff', text: '#6a6d78', grid: '#eceff3', border: '#d6d9e0', paneSep: '#d6d9e0' },
}

/** Heikin Ashi transform */
function toHeikinAshi(bars: Bar[]): Bar[] {
  const out: Bar[] = []
  let prevOpen = bars.length ? (bars[0].open + bars[0].close) / 2 : 0
  let prevClose = 0
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]
    const close = (b.open + b.high + b.low + b.close) / 4
    const open = i === 0 ? (b.open + b.close) / 2 : (prevOpen + prevClose) / 2
    const high = Math.max(b.high, open, close)
    const low = Math.min(b.low, open, close)
    out.push({ time: b.time, open, high, low, close, volume: b.volume })
    prevOpen = open
    prevClose = close
  }
  return out
}

const CHART_TYPES: { id: ChartType; labelKey: 'candles' | 'heikin' | 'lineChart' | 'areaChart'; short: string }[] = [
  { id: 'candles', labelKey: 'candles', short: 'C' },
  { id: 'heikin', labelKey: 'heikin', short: 'HA' },
  { id: 'line', labelKey: 'lineChart', short: 'L' },
  { id: 'area', labelKey: 'areaChart', short: 'A' },
]

export function ChartPanel() {
  const lang = useApp((s) => s.lang)
  const theme = useApp((s) => s.theme)
  const setTheme = useApp((s) => s.setTheme)
  const symbol = useApp((s) => s.symbol)
  const interval = useApp((s) => s.interval)
  const setSymbol = useApp((s) => s.setSymbol)
  const setInterval = useApp((s) => s.setInterval)
  const chartType = useApp((s) => s.chartType)
  const setChartType = useApp((s) => s.setChartType)
  const overlaySymbol = useApp((s) => s.overlaySymbol)
  const setOverlaySymbol = useApp((s) => s.setOverlaySymbol)
  const indicators = useApp((s) => s.indicators)
  const removeIndicator = useApp((s) => s.removeIndicator)

  const { bars, source, reload } = useKlines(symbol, interval, 500)
  const overlay = useKlines(overlaySymbol || 'BTCUSDT', interval, 500, false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [tool, setTool] = useState<Tool>('cursor')
  const [drawColor, setDrawColor] = useState(DRAW_COLORS[0])
  const [crosshairData, setCrosshairData] = useState<{ o: number; h: number; l: number; c: number; time: number } | null>(null)
  const [legendValues, setLegendValues] = useState<{ uid: string; name: string; values: (string | null)[] }[]>([])
  const [textInput, setTextInput] = useState<{ x: number; y: number; pt: DrawingPoint } | null>(null)
  const [textValue, setTextValue] = useState('')
  const [overlayQuery, setOverlayQuery] = useState('')
  const [overlayOpen, setOverlayOpen] = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const mainRef = useRef<ISeriesApi<'Candlestick' | 'Line' | 'Area'> | null>(null)
  const mainKindRef = useRef<ChartType>('candles')
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null)
  const ovlSeriesRef = useRef<ISeriesApi<'Line'> | null>(null)
  const indSeriesRef = useRef<Map<string, ISeriesApi<any>[]>>(new Map())
  const markersRef = useRef<Map<string, ISeriesMarkersPluginApi<Time>>>(new Map())
  const markersDataRef = useRef<SeriesMarker<Time>[]>([])
  const priceLinesRef = useRef<IPriceLine[]>([])
  const tradesMarkersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const resultsRef = useRef<Map<string, RunResult>>(new Map())

  // drawings
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const pendingRef = useRef<{ tool: Tool; p1: DrawingPoint; p2: DrawingPoint } | null>(null)
  const barsRef = useRef<Bar[]>([])

  // candles / HA bars for display (indicators always run on raw bars)
  const displayBars = useMemo(() => (chartType === 'heikin' ? toHeikinAshi(bars) : bars), [bars, chartType])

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

  const priceToCoord = useCallback((price: number): number | null => {
    const s = mainRef.current
    if (!s) return null
    try {
      return s.priceToCoordinate(price)
    } catch {
      return null
    }
  }, [])

  // ---------- chart init ----------
  useEffect(() => {
    if (!containerRef.current) return
    const c = THEME_COLORS.dark
    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: c.bg },
        textColor: c.text,
        fontSize: 11,
        panes: { separatorColor: c.paneSep, separatorHoverColor: '#2962ff33' },
      },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: {
        borderColor: c.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 8,
      },
      rightPriceScale: { borderColor: c.border, scaleMargins: { top: 0.1, bottom: 0.22 } },
      leftPriceScale: { visible: false },
    })
    chartRef.current = chart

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
      const cs = mainRef.current
      if (!cs || !param.time) {
        setCrosshairData(null)
        return
      }
      const data = param.seriesData.get(cs) as
        | { open: number; high: number; low: number; close: number }
        | { value: number }
        | undefined
      if (data) {
        if ('open' in data) {
          setCrosshairData({ o: data.open, h: data.high, l: data.low, c: data.close, time: param.time as number })
        } else if ('value' in data) {
          setCrosshairData({ o: data.value, h: data.value, l: data.value, c: data.value, time: param.time as number })
        }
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
      mainRef.current = null
      volumeRef.current = null
      ovlSeriesRef.current = null
      indSeriesRef.current = new Map()
      markersRef.current = new Map()
      tradesMarkersRef.current = null
    }
  }, [])

  // ---------- theme ----------
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const c = THEME_COLORS[theme]
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: c.bg },
        textColor: c.text,
        panes: { separatorColor: c.paneSep, separatorHoverColor: '#2962ff33' },
      },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      timeScale: { borderColor: c.border },
      rightPriceScale: { borderColor: c.border },
    })
  }, [theme])

  // ---------- main price series (type-dependent) ----------
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    // remove previous main series + markers attached to it
    if (mainRef.current) {
      try {
        chart.removeSeries(mainRef.current)
      } catch {}
      mainRef.current = null
    }
    if (tradesMarkersRef.current) {
      tradesMarkersRef.current.setMarkers([])
      tradesMarkersRef.current = null
    }
    markersRef.current.delete('main')

    if (chartType === 'candles' || chartType === 'heikin') {
      const s = chart.addSeries(CandlestickSeries, {
        upColor: '#26a69a',
        downColor: '#f23645',
        borderVisible: false,
        wickUpColor: '#26a69a',
        wickDownColor: '#f23645',
      })
      mainRef.current = s as ISeriesApi<'Candlestick'>
    } else if (chartType === 'line') {
      const s = chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
        priceLineVisible: true,
      })
      mainRef.current = s as ISeriesApi<'Line'>
    } else {
      const s = chart.addSeries(AreaSeries, {
        lineColor: '#2962ff',
        topColor: 'rgba(41,98,255,0.28)',
        bottomColor: 'rgba(41,98,255,0.02)',
        lineWidth: 2,
        priceLineVisible: true,
      })
      mainRef.current = s as ISeriesApi<'Area'>
    }
    mainKindRef.current = chartType

    // re-attach stored markers to the new main series
    if (markersDataRef.current.length && mainRef.current) {
      const plugin = createSeriesMarkers(mainRef.current as ISeriesApi<'Candlestick'>, [...markersDataRef.current])
      tradesMarkersRef.current = plugin
      markersRef.current.set('main', plugin)
    }

    // feed current data
    const data = displayBars.map((b) =>
      chartType === 'candles' || chartType === 'heikin'
        ? { time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close }
        : { time: b.time as UTCTimestamp, value: b.close }
    )
    try {
      ;(mainRef.current as unknown as { setData: (d: unknown) => void }).setData(data)
    } catch {}
  }, [chartType])

  // ---------- feed candles + volume ----------
  useEffect(() => {
    const main = mainRef.current
    const vol = volumeRef.current
    if (!main || !vol || bars.length === 0) return
    const isOHLC = mainKindRef.current === 'candles' || mainKindRef.current === 'heikin'
    const src = mainKindRef.current === 'heikin' ? displayBars : bars
    const mainData = isOHLC
      ? src.map((b) => ({ time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close }))
      : src.map((b) => ({ time: b.time as UTCTimestamp, value: b.close }))
    const volData = bars.map((b) => ({
      time: b.time as UTCTimestamp,
      value: b.volume,
      color: b.close >= b.open ? 'rgba(38,166,154,0.45)' : 'rgba(242,54,69,0.45)',
    }))
    try {
      ;(main as unknown as { setData: (d: unknown) => void }).setData(mainData)
    } catch {}
    vol.setData(volData)
  }, [bars, displayBars])

  // fit content once the data for the new symbol/interval has actually landed
  // (a plain [symbol, interval] effect fires too early, while bars are still the old ones)
  const pendingFitRef = useRef(true)
  useEffect(() => {
    pendingFitRef.current = true
  }, [symbol, interval])
  useEffect(() => {
    if (!chartRef.current || bars.length === 0) return
    if (pendingFitRef.current) {
      chartRef.current.timeScale().fitContent()
      pendingFitRef.current = false
    }
  }, [bars])

  // ---------- symbol overlay comparison ----------
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    if (ovlSeriesRef.current) {
      try {
        chart.removeSeries(ovlSeriesRef.current)
      } catch {}
      ovlSeriesRef.current = null
    }
    if (!overlaySymbol || overlay.bars.length === 0 || bars.length === 0) return
    const s = chart.addSeries(
      LineSeries,
      {
        color: '#ff9800',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        priceScaleId: 'ovl',
      },
      0
    )
    s.priceScale().applyOptions({ visible: false, scaleMargins: { top: 0.1, bottom: 0.22 } })
    // scale overlay so its first close matches the main symbol's first close
    const firstMain = bars[0].close
    const firstOvl = overlay.bars[0].close
    if (firstOvl > 0) {
      const factor = firstMain / firstOvl
      s.setData(
        overlay.bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close * factor }))
      )
    }
    ovlSeriesRef.current = s
  }, [overlaySymbol, overlay.bars, bars])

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
    for (const [key, m] of markersRef.current) {
      if (key !== 'main') m.setMarkers([])
    }
    markersRef.current = new Map([...markersRef.current].filter(([k]) => k === 'main'))
    for (const pl of priceLinesRef.current) {
      try {
        ;(mainRef.current as unknown as ISeriesApi<'Line'> | null)?.removePriceLine(pl)
      } catch {}
    }
    priceLinesRef.current = []
    // remove panes beyond 0
    try {
      const paneCount = chart.panes().length
      for (let i = paneCount - 1; i >= 1; i--) chart.removePane(i)
    } catch {}
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    const main = mainRef.current
    if (!chart || !main || bars.length === 0) return

    clearIndicatorSeries()

    let paneIdx = 1
    const allMarkers: SeriesMarker<Time>[] = []
    const mainMarkers: SeriesMarker<Time>[] = []

    for (const ind of indicators) {
      const res = results.get(ind.uid)
      if (!res || !res.ok) continue

      const seriesArr: ISeriesApi<any>[] = []
      const paneBase = res.meta.overlay || res.meta.kind === 'strategy' ? 0 : paneIdx++

      // plots
      for (const plot of res.plots) {
        const pane = plot.overlay ? 0 : paneBase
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

      // hlines (attach as price lines to the main or first pane series)
      for (const hl of res.hlines) {
        const target = hl.overlay ? main : seriesArr[0]
        if (!target) continue
        try {
          const pl = (target as unknown as ISeriesApi<'Line'>).createPriceLine({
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
      const sizeMap: Record<string, number> = { tiny: 0.5, s: 0.7, small: 0.9, normal: 1.4, large: 2, huge: 3 }
      for (const shape of res.shapes) {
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

      // strategy trades → markers + pnl labels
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

    // apply markers: main-series (overlay shapes & trades) + pane markers go on the main series
    mainMarkers.push(...allMarkers)
    markersDataRef.current = mainMarkers
    if (tradesMarkersRef.current) {
      tradesMarkersRef.current.setMarkers(mainMarkers)
    } else if (mainMarkers.length) {
      mainMarkers.sort((a, b) => (a.time as number) - (b.time as number))
      const plugin = createSeriesMarkers(main as ISeriesApi<'Candlestick'>, mainMarkers)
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
        const ds = (j.data || []).map(
          (d: { id: string; tool: string; points: string; color: string; text?: string }) => ({
            id: d.id,
            tool: d.tool,
            points: JSON.parse(d.points),
            color: d.color,
            text: d.text,
          })
        )
        setDrawings(ds)
      })
      .catch(() => {})
  }, [symbol, interval])

  // ---------- drawing overlay ----------
  const toCoords = useCallback((p: DrawingPoint): { x: number; y: number } | null => {
    const chart = chartRef.current
    if (!chart) return null
    const x = chart.timeScale().timeToCoordinate(p.time as Time)
    const y = priceToCoord(p.price)
    if (x === null || y === null) return null
    return { x, y }
  }, [priceToCoord])

  const fromCoords = useCallback((x: number, y: number): DrawingPoint | null => {
    const chart = chartRef.current
    const main = mainRef.current
    if (!chart || !main) return null
    const time = chart.timeScale().coordinateToTime(x)
    const price = main.coordinateToPrice(y)
    if (time === null || price === null) return null
    return { time: time as number, price: price as number }
  }, [])

  const redrawCanvas = useCallback(() => {
    const canvas = overlayCanvasRef.current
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
    const isLight = theme === 'light'
    const labelBg = isLight ? 'rgba(255,255,255,0.92)' : 'rgba(0,0,0,0.65)'
    const labelFg = isLight ? '#131722' : '#d1d4dc'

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
    void drawSeg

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
      } else if (d.tool === 'circle' && d.points.length === 2) {
        const a = toCoords(d.points[0])
        const b = toCoords(d.points[1])
        if (a && b) {
          ctx.strokeStyle = d.color
          ctx.fillStyle = d.color + '1e'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.ellipse(
            (a.x + b.x) / 2,
            (a.y + b.y) / 2,
            Math.abs(b.x - a.x) / 2,
            Math.abs(b.y - a.y) / 2,
            0,
            0,
            Math.PI * 2
          )
          ctx.fill()
          ctx.stroke()
        }
      } else if (d.tool === 'text' && d.points.length >= 1) {
        const a = toCoords(d.points[0])
        if (a) {
          ctx.fillStyle = d.color
          ctx.font = 'bold 12px ' + (isLight ? 'system-ui' : 'system-ui')
          const lines = (d.text || '').split('\n')
          lines.forEach((ln, li) => ctx.fillText(ln, a.x, a.y + li * 14))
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
            const y = priceToCoord(price)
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
          const y = priceToCoord(price)
          if (y === null || y === undefined) continue
          ctx.beginPath()
          ctx.moveTo(toCoords(pending.p1)?.x ?? 0, y)
          ctx.lineTo(toCoords(pending.p2)?.x ?? rect.width, y)
          ctx.stroke()
        }
      } else if (pending.tool === 'measure') {
        const a = toCoords(pending.p1)
        const b = toCoords(pending.p2)
        if (a && b) {
          // measure box
          ctx.fillStyle = '#2962ff18'
          ctx.strokeStyle = '#2962ff'
          ctx.setLineDash([])
          ctx.beginPath()
          ctx.rect(a.x, b.y, b.x - a.x, a.y - b.y)
          ctx.fill()
          ctx.stroke()
          // label
          const pct = pending.p1.price !== 0 ? ((pending.p2.price - pending.p1.price) / pending.p1.price) * 100 : 0
          const absPct = Math.abs(pct)
          const col = pct >= 0 ? '#26a69a' : '#f23645'
          const barsCount = Math.abs(pending.p2.time - pending.p1.time)
          const txt = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%  ·  ${fmtPrice(pending.p2.price - pending.p1.price)}  ·  ~${barsCount} ${t('bars', lang)}`
          ctx.font = 'bold 11px system-ui'
          const w = ctx.measureText(txt).width + 12
          const lx = Math.min(a.x, b.x)
          const ly = Math.min(a.y, b.y) - 20
          ctx.setLineDash([])
          ctx.fillStyle = col
          ctx.beginPath()
          ctx.roundRect(lx, ly, w, 18, 4)
          ctx.fill()
          ctx.fillStyle = '#ffffff'
          ctx.fillText(txt, lx + 6, ly + 13)
          void absPct
          void labelBg
          void labelFg
        }
      } else if (pending.tool === 'circle') {
        const a = toCoords(pending.p1)
        const b = toCoords(pending.p2)
        if (a && b) {
          ctx.beginPath()
          ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2)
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
  }, [drawings, drawColor, toCoords, priceToCoord, theme, lang])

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

  const saveDrawing = (d: Drawing) => {
    setDrawings((ds) => [...ds, d])
    fetch('/api/drawings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ symbol, interval, tool: d.tool, points: d.points, color: d.color, text: d.text }),
    })
      .then((r) => r.json())
      .then((j) => {
        if (j.data?.id) {
          setDrawings((ds) => ds.map((x) => (x.id === d.id ? { ...x, id: j.data.id } : x)))
        }
      })
  }

  // pointer handlers
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'cursor') return
    const rect = overlayCanvasRef.current!.getBoundingClientRect()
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
      saveDrawing({ id: `local-${Date.now()}`, tool: 'hline', points: [pt], color: drawColor })
      return
    }

    if (tool === 'text') {
      setTextInput({ x, y, pt })
      setTextValue('')
      return
    }

    pendingRef.current = { tool, p1: pt, p2: pt }
    ;(e.target as HTMLCanvasElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pending = pendingRef.current
    if (!pending) return
    const rect = overlayCanvasRef.current!.getBoundingClientRect()
    const pt = fromCoords(e.clientX - rect.left, e.clientY - rect.top)
    if (!pt) return
    pending.p2 = pt
    redrawCanvas()
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pending = pendingRef.current
    if (!pending) return
    const rect = overlayCanvasRef.current!.getBoundingClientRect()
    const pt = fromCoords(e.clientX - rect.left, e.clientY - rect.top)
    pendingRef.current = null
    if (!pt) return
    if (pending.tool === 'measure') {
      // transient — just repaint without the measure box
      redrawCanvas()
      return
    }
    const isSame = pending.p1.time === pt.time && Math.abs(pending.p1.price - pt.price) < 1e-12
    if (isSame) return // discard tiny drags
    saveDrawing({ id: `local-${Date.now()}`, tool: pending.tool, points: [pending.p1, pt], color: drawColor })
    void e
  }

  const submitText = () => {
    if (textInput && textValue.trim()) {
      saveDrawing({ id: `local-${Date.now()}`, tool: 'text', points: [textInput.pt], color: drawColor, text: textValue.trim() })
    }
    setTextInput(null)
    setTextValue('')
  }

  const clearAllDrawings = () => {
    fetch(`/api/drawings?all=1&symbol=${symbol}&interval=${interval}`, { method: 'DELETE' }).then(() =>
      setDrawings([])
    )
  }

  // last price for ticker (raw bars, not HA)
  const lastBar = bars.length ? bars[bars.length - 1] : null
  const prevBar = bars.length > 1 ? bars[bars.length - 2] : null
  const priceChange = lastBar && prevBar ? lastBar.close - prevBar.close : 0
  const priceChangePct = prevBar && prevBar.close !== 0 ? (priceChange / prevBar.close) * 100 : 0

  const tools: { id: Tool; icon: React.ReactNode; label: string }[] = [
    { id: 'cursor', icon: <MousePointer2 className="h-4 w-4" />, label: t('cursor', lang) },
    { id: 'trendline', icon: <TrendingUp className="h-4 w-4" />, label: t('trendline', lang) },
    { id: 'hline', icon: <Minus className="h-4 w-4" />, label: t('hline', lang) },
    { id: 'rect', icon: <Square className="h-4 w-4" />, label: t('rect', lang) },
    { id: 'circle', icon: <Circle className="h-4 w-4" />, label: t('circle', lang) },
    { id: 'fib', icon: <Ruler className="h-4 w-4" />, label: t('fib', lang) },
    { id: 'text', icon: <Type className="h-4 w-4" />, label: t('text', lang) },
    { id: 'measure', icon: <Scaling className="h-4 w-4" />, label: t('measure', lang) },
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
        {/* chart type */}
        <div className="flex items-center gap-0.5 rounded-md bg-secondary p-0.5" title={t('chartType', lang)}>
          {CHART_TYPES.map((ct) => (
            <button
              key={ct.id}
              onClick={() => setChartType(ct.id)}
              title={t(ct.labelKey, lang)}
              className={cn(
                'h-7 min-w-8 rounded px-1.5 text-[11px] font-bold transition-colors',
                chartType === ct.id ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'
              )}
              dir="ltr"
            >
              {ct.short}
            </button>
          ))}
        </div>
        {/* overlay compare */}
        <div className="relative">
          <button
            onClick={() => setOverlayOpen((v) => !v)}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors',
              overlaySymbol ? 'bg-orange-600 text-white' : 'bg-secondary text-muted-foreground hover:text-foreground'
            )}
            title={t('overlay', lang)}
          >
            {overlaySymbol ? `${symbol}/${overlaySymbol}` : t('overlayOff', lang)}
          </button>
          {overlayOpen && (
            <div className="absolute top-9 z-30 w-52 rounded-lg border border-border bg-card p-2 shadow-xl">
              <input
                value={overlayQuery}
                onChange={(e) => setOverlayQuery(e.target.value.toUpperCase())}
                placeholder={t('searchSymbol', lang)}
                className="mb-2 w-full rounded bg-secondary px-2 py-1.5 text-xs outline-none"
                dir="ltr"
              />
              <div className="flex items-center justify-between gap-1.5">
                <button
                  onClick={() => {
                    setOverlaySymbol('')
                    setOverlayOpen(false)
                  }}
                  className="flex-1 rounded bg-secondary px-2 py-1.5 text-[11px] hover:bg-secondary/70"
                >
                  {t('overlayOff', lang)}
                </button>
                <button
                  onClick={() => {
                    const s = overlayQuery.trim() || (symbol === 'BTCUSDT' ? 'ETHUSDT' : 'BTCUSDT')
                    setOverlaySymbol(s)
                    setOverlayOpen(false)
                  }}
                  className="flex-1 rounded bg-primary px-2 py-1.5 text-[11px] font-medium text-white"
                  dir="ltr"
                >
                  {overlayQuery.trim() || 'ETHUSDT'}
                </button>
              </div>
            </div>
          )}
        </div>
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-muted-foreground hover:text-foreground"
          aria-label={t('theme', lang)}
          title={theme === 'dark' ? t('light', lang) : t('dark', lang)}
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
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
          {overlaySymbol && (
            <span className="flex items-center gap-1.5 rounded-md bg-orange-600/15 px-2 py-1 text-[11px] font-medium text-orange-500" dir="ltr">
              <Activity className="h-3 w-3" />
              {overlaySymbol}
              <button onClick={() => setOverlaySymbol('')} className="hover:text-destructive" aria-label="remove overlay">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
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
        <div className="flex flex-col gap-1 overflow-y-auto rounded-lg bg-card p-1">
          {tools.map((tl) => (
            <button
              key={tl.id}
              title={tl.label}
              onClick={() => setTool(tl.id)}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors',
                tool === tl.id
                  ? 'bg-primary text-white'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {tl.icon}
            </button>
          ))}
          <div className="my-0.5 h-px shrink-0 bg-border" />
          <div className="flex flex-col items-center gap-1 py-0.5">
            {DRAW_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setDrawColor(c)}
                className={cn(
                  'h-3.5 w-3.5 shrink-0 rounded-full border',
                  drawColor === c ? 'border-foreground scale-110' : 'border-transparent'
                )}
                style={{ backgroundColor: c }}
                aria-label={`color ${c}`}
              />
            ))}
          </div>
          <div className="my-0.5 h-px shrink-0 bg-border" />
          <button
            title={t('clearDrawings', lang)}
            onClick={clearAllDrawings}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* chart container */}
        <div className="relative min-w-0 flex-1 overflow-hidden rounded-lg bg-card">
          <div ref={containerRef} className="absolute inset-0" />
          <canvas
            ref={overlayCanvasRef}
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
              <div
                className="flex gap-2 rounded px-2 py-1 text-[10px] tabular-nums backdrop-blur-sm" dir="ltr"
                style={{
                  background: theme === 'light' ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.6)',
                  color: theme === 'light' ? '#131722' : '#9598a1',
                }}
              >
                <span>O <span className="font-semibold" style={{ color: theme === 'light' ? '#131722' : '#d1d4dc' }}>{fmtPrice(crosshairData.o)}</span></span>
                <span>H <span className="font-semibold" style={{ color: theme === 'light' ? '#131722' : '#d1d4dc' }}>{fmtPrice(crosshairData.h)}</span></span>
                <span>L <span className="font-semibold" style={{ color: theme === 'light' ? '#131722' : '#d1d4dc' }}>{fmtPrice(crosshairData.l)}</span></span>
                <span>C <span className="font-semibold" style={{ color: theme === 'light' ? '#131722' : '#d1d4dc' }}>{fmtPrice(crosshairData.c)}</span></span>
              </div>
            )}
          </div>
          {/* text tool input */}
          {textInput && (
            <div
              className="absolute z-30 flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-xl"
              style={{ left: Math.min(textInput.x, 240), top: Math.max(4, textInput.y - 40) }}
            >
              <input
                autoFocus
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitText()
                  if (e.key === 'Escape') setTextInput(null)
                }}
                placeholder={t('textPrompt', lang)}
                className="w-40 rounded bg-secondary px-2 py-1.5 text-xs outline-none"
              />
              <button onClick={submitText} className="rounded bg-primary px-2 py-1.5 text-xs font-medium text-white">
                {t('ok', lang)}
              </button>
              <button onClick={() => setTextInput(null)} className="rounded bg-secondary px-2 py-1.5 text-xs">
                {t('cancel', lang)}
              </button>
            </div>
          )}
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

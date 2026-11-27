// Pine Script engine — shared types

import type { Expr, CallExpr, FuncDefStmt } from './parser'

export interface PineColor {
  r: number
  g: number
  b: number
  a: number // 0..1
}

export interface SourceRef {
  __source: string
}

export interface PlotHandle {
  __plot: number
}

export interface FuncRef {
  __func: FuncDefStmt
  name: string
}

export type PineValue =
  | number
  | boolean
  | string
  | PineColor
  | SourceRef
  | PlotHandle
  | FuncRef
  | PineValue[]
  | null

export interface Bar {
  time: number // unix seconds
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export class PineRuntimeError extends Error {
  line: number
  constructor(message: string, line = 0) {
    super(message)
    this.line = line
  }
}

// ---------- Outputs ----------

export type PlotStyle =
  | 'line'
  | 'linebr'
  | 'histogram'
  | 'columns'
  | 'circles'
  | 'area'
  | 'stepline'

export interface PlotOut {
  id: number
  title: string
  data: (number | null)[]
  color: string // css
  colorData?: (string | null)[] // per-bar colors
  style: PlotStyle
  lineWidth: number
  histbase: number
  overlay: boolean
  display: boolean
}

export interface ShapeMarker {
  index: number
  position: 'aboveBar' | 'belowBar' | 'inBar'
  shape: string
  color: string
  text: string
  size: string
}

export interface ShapeOut {
  id: number
  title: string
  markers: ShapeMarker[]
  overlay: boolean
}

export interface HLineOut {
  id: number
  price: number
  title: string
  color: string
  style: 'solid' | 'dashed' | 'dotted'
  overlay: boolean
}

export interface FillOut {
  id: number
  title: string
  a: number // plot id
  b: number // plot id
  color: string
  overlay: boolean
}

export interface AlertCondOut {
  title: string
  message: string
  data: boolean[]
}

export type InputKind = 'int' | 'float' | 'bool' | 'string' | 'color' | 'source'

export interface InputDesc {
  id: number // node id
  kind: InputKind
  title: string
  defval: number | boolean | string
  minval?: number
  maxval?: number
  step?: number
  options?: string[]
  group?: string
  inline?: string
  tooltip?: string
}

export interface ScriptMeta {
  kind: 'indicator' | 'strategy'
  title: string
  shortTitle: string
  overlay: boolean
  precision?: number
  format?: string
  initialCapital: number
  commissionPct: number
  pyramiding: number
}

export interface TradeRecord {
  side: 'long' | 'short'
  entryIndex: number
  entryTime: number
  entryPrice: number
  exitIndex: number
  exitTime: number
  exitPrice: number
  qty: number
  pnlQuote: number
  pnlPct: number
  reason: string
  barsHeld: number
}

export interface StrategyReport {
  initialCapital: number
  finalEquity: number
  netProfit: number
  netProfitPct: number
  totalTrades: number
  wins: number
  losses: number
  winRate: number
  profitFactor: number
  maxDrawdownPct: number
  avgTradePct: number
  bestTradePct: number
  worstTradePct: number
  longTrades: number
  shortTrades: number
  sharpe: number
  buyHoldPct: number
  exposurePct: number
  commissionPaid: number
  equityCurve: number[] // per bar
  trades: TradeRecord[]
  openPosition: {
    side: 'long' | 'short'
    entryPrice: number
    qty: number
    entryIndex: number
    unrealizedPct: number
  } | null
}

export interface DebugVar {
  name: string
  isVar: boolean
  last: PineValue
  series: (number | null)[] // numeric projection of the last 400 bars
}

export interface RunResult {
  ok: boolean
  error?: { message: string; line: number }
  meta: ScriptMeta
  bars: number
  plots: PlotOut[]
  shapes: ShapeOut[]
  hlines: HLineOut[]
  bgcolors: (string | null)[]
  barcolors: (string | null)[]
  fills: FillOut[]
  alertConditions: AlertCondOut[]
  inputs: InputDesc[]
  firedAlerts: { message: string; index: number }[]
  strategy?: StrategyReport
  debugVars?: DebugVar[]
  runtimeMs: number
}

export type PositionMode = 'percent' | 'fixed' | 'risk'

export interface BacktestSettings {
  commissionPct: number
  slippagePct: number
  positionMode: PositionMode
  positionValue: number // percent of equity | fixed USD | risk percent
  initialCapital: number
}

// Structural API of the runtime exposed to builtins
export interface RtApi {
  i: number
  n: number
  bar: Bar
  bars: Bar[]
  symbol: string
  timeFrame: string
  meta: ScriptMeta
  isLastBar: boolean
  inputs: InputDesc[]
  paramOverrides: Record<number, number | boolean | string>
  plots: PlotOut[]
  shapes: ShapeOut[]
  hlines: HLineOut[]
  bgcolors: (string | null)[]
  barcolors: (string | null)[]
  fills: FillOut[]
  alertConditions: AlertCondOut[]
  firedAlerts: { message: string; index: number }[]
}

// ---------- Builtin function context ----------

export interface NodeState {
  barId: number
  value: PineValue
  data: Record<string, unknown> | null
}

export interface BuiltinArg {
  name?: string
  value: PineValue
  node: Expr
}

export interface BuiltinCtx {
  rt: RtApi
  node: CallExpr
  state: NodeState
  args: BuiltinArg[]
  raw(pos: number, name?: string): PineValue
  num(pos: number, name?: string, def?: number | null): number | null
  int(pos: number, name?: string, def?: number | null): number | null
  bool(pos: number, name?: string, def?: boolean | null): boolean | null
  str(pos: number, name?: string, def?: string | null): string | null
  color(pos: number, name?: string, def?: string | null): PineColor | null
  named(name: string): BuiltinArg | undefined
  has(pos: number, name?: string): boolean
}

export type BuiltinFn = (ctx: BuiltinCtx) => PineValue

// ---------- Color helpers ----------

export function hexToColor(hex: string): PineColor {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  let a = 1
  if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255
  return { r, g, b, a }
}

export function colorToCss(c: PineColor | string | null): string {
  if (!c) return 'rgba(0,0,0,0)'
  if (typeof c === 'string') return c
  return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${c.a})`
}

export function isColor(v: PineValue): v is PineColor {
  return (
    v !== null &&
    typeof v === 'object' &&
    !('__source' in v) &&
    !('__plot' in v) &&
    !('__func' in v) &&
    !Array.isArray(v) &&
    'r' in v
  )
}

export function toColor(v: PineValue): PineColor {
  if (isColor(v)) return v
  if (typeof v === 'string') return hexToColor(v)
  return hexToColor('#2962FF')
}

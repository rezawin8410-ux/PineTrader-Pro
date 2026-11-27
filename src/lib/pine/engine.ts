// Pine Script engine — Runtime
// Bar-by-bar execution model matching Pine Script semantics:
// each statement executes once per bar; variables keep per-bar history;
// ta.* calls maintain incremental state keyed by AST node.

import {
  Program,
  Expr,
  Stmt,
  IdentExpr,
  CallExpr,
  MemberExpr,
  IndexExpr,
  BinExpr,
  UnExpr,
  TernExpr,
  ArrExpr,
  IfExpr,
  IfStmt,
  DeclStmt,
  ReassignStmt,
  TupleDeclStmt,
  ExprStmt,
  ForStmt,
  FuncDefStmt,
  parse,
} from './parser'
import { PineSyntaxError } from './lexer'
import {
  Bar,
  PineValue,
  PineColor,
  PineRuntimeError,
  RunResult,
  PlotOut,
  ShapeOut,
  HLineOut,
  InputDesc,
  ScriptMeta,
  StrategyReport,
  TradeRecord,
  SourceRef,
  PlotHandle,
  FuncRef,
  hexToColor,
  colorToCss,
  isColor,
  toColor,
  BuiltinCtx,
  BuiltinFn,
  BuiltinArg,
  NodeState,
  BacktestSettings,
  DebugVar,
} from './types'
import { NS_TA, NS_MATH, NS_STR, NS_COLOR, NS_INPUT, TOPLEVEL } from './builtins'

// ---------- constants ----------

const COLOR_CONSTS: Record<string, string> = {
  aqua: '#00BCD4',
  black: '#363A45',
  blue: '#2962FF',
  fuchsia: '#E040FB',
  gray: '#787B86',
  green: '#4CAF50',
  lime: '#00E676',
  maroon: '#880E4F',
  navy: '#311B92',
  olive: '#808080',
  orange: '#FF9800',
  purple: '#9C27B0',
  red: '#F23645',
  silver: '#B2B5BE',
  teal: '#00897B',
  white: '#FFFFFF',
  yellow: '#FFEB3B',
}

const NAME_CONSTS: Record<string, PineValue> = {
  'strategy.long': 'long',
  'strategy.short': 'short',
  'display.all': 'all',
  'display.none': 'none',
  'display.pane': 'pane',
  'display.price_scale': 'all',
  'display.status_line': 'all',
  'display.data_window': 'all',
  'format.price': 'price',
  'format.volume': 'volume',
  'format.inherit': 'inherit',
  'hline.style_solid': 'solid',
  'hline.style_dashed': 'dashed',
  'hline.style_dotted': 'dotted',
  'text.align_center': 'center',
  'text.align_left': 'left',
  'text.align_right': 'right',
  'math.pi': Math.PI,
  'math.e': Math.E,
  'math.phi': 1.618033988749895,
  'math.rphi': 0.618033988749895,
  'math.inf': Infinity,
  'math.nan': null,
  'na': null,
}

// shape/location/size/style constants become strings prefixed for identification
const PREFIXED_NS: Record<string, string> = {
  shape: 'shape',
  location: 'location',
  size: 'size',
  plot: 'style',
  position: 'position',
  scale: 'scale',
  extend: 'extend',
  barmerge: 'barmerge',
  adjust: 'adjust',
  currency: 'currency',
  session: 'session',
  backadjustment: 'backadjustment',
  settlement: 'settlement',
  order: 'order',
  xloc: 'xloc',
  yloc: 'yloc',
  label: 'label',
  line: 'line',
  box: 'box',
  table: 'table',
  alert: 'alert',
  format: 'format',
  hline: 'hline',
  text: 'text',
  display: 'display',
}

const SOURCE_SERIES: Record<string, keyof Bar | 'hl2' | 'hlc3' | 'ohlc4'> = {
  open: 'open',
  high: 'high',
  low: 'low',
  close: 'close',
  volume: 'volume',
  hl2: 'hl2',
  hlc3: 'hlc3',
  ohlc4: 'ohlc4',
}

// ---------- scopes ----------

interface VarCell {
  name: string
  isVar: boolean
  initDone: boolean
  history: PineValue[]
}

interface Scope {
  vars: Map<string, VarCell>
  parent: Scope | null
}

interface FuncSiteState {
  locals: Map<string, VarCell>
}

interface RuntimeOptions {
  symbol: string
  timeFrame: string
  paramOverrides: Record<number, number | boolean | string>
  backtest?: Partial<BacktestSettings>
}

interface StrategyRuntime {
  position: {
    side: 'long' | 'short'
    entryPrice: number
    qty: number
    entryIndex: number
    entryTime: number
    entryId: string
  } | null
  cash: number
  equity: number
  equityCurve: number[]
  trades: TradeRecord[]
  pendingEntry: { id: string; side: 'long' | 'short'; qty: number | null } | null
  pendingClose: boolean
  brackets: { stop?: number | null; limit?: number | null; fromId?: string } | null
  commissionPct: number
  initialCapital: number
  slippagePct: number
  positionMode: 'percent' | 'fixed' | 'risk'
  positionValue: number
  commissionPaid: number
}

const TF_MS: Record<string, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '8h': 28_800_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '3d': 259_200_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
}

// ---------- Runtime ----------

export class PineRuntime {
  bars: Bar[] = []
  i = 0
  n = 0
  symbol = 'BTCUSDT'
  timeFrame = '1h'

  get bar(): Bar {
    return this.bars[this.i]
  }

  meta: ScriptMeta = {
    kind: 'indicator',
    title: 'Untitled',
    shortTitle: 'Untitled',
    overlay: false,
    initialCapital: 10000,
    commissionPct: 0.05,
    pyramiding: 0,
  }
  inputs: InputDesc[] = []
  plots: PlotOut[] = []
  shapes: ShapeOut[] = []
  hlines: HLineOut[] = []
  bgcolors: (string | null)[] = []
  barcolors: (string | null)[] = []
  fills: RunResult['fills'] = []
  alertConditions: RunResult['alertConditions'] = []
  firedAlerts: { message: string; index: number }[] = []
  isLastBar = false
  paramOverrides: Record<number, number | boolean | string> = {}

  private program: Program | null = null
  private globalScope: Scope | null = null
  private funcSites = new Map<number, FuncSiteState>()
  private memo = new Map<number, { bar: number; value: PineValue }>()
  private nodeStates = new Map<number, NodeState>()
  private exprDepth = 0
  private loopDepth = 0
  private lastExprValue: PineValue = null
  private strategy: StrategyRuntime | null = null
  private funcs = new Map<string, FuncRef>()
  private callStackDepth = 0

  loadBars(bars: Bar[]) {
    this.bars = bars
    this.n = bars.length
  }

  reset() {
    this.globalScope = { vars: new Map(), parent: null }
    this.funcSites = new Map()
    this.memo = new Map()
    this.nodeStates = new Map()
    this.inputs = []
    this.plots = []
    this.shapes = []
    this.hlines = []
    this.bgcolors = new Array(this.n).fill(null)
    this.barcolors = new Array(this.n).fill(null)
    this.fills = []
    this.alertConditions = []
    this.firedAlerts = []
    this.lastExprValue = null
    this.loopDepth = 0
    this.callStackDepth = 0
    this.meta = {
      kind: 'indicator',
      title: 'Untitled',
      shortTitle: 'Untitled',
      overlay: false,
      initialCapital: 10000,
      commissionPct: 0.05,
      pyramiding: 0,
    }
    const bt = this.backtestOpts
    const ic = bt.initialCapital ?? 10000
    const comm = bt.commissionPct ?? this.meta.commissionPct
    this.meta.initialCapital = ic
    this.meta.commissionPct = comm
    this.strategy = {
      position: null,
      cash: ic,
      equity: ic,
      equityCurve: [],
      trades: [],
      pendingEntry: null,
      pendingClose: false,
      brackets: null,
      commissionPct: comm,
      initialCapital: ic,
      slippagePct: bt.slippagePct ?? 0,
      positionMode: bt.positionMode ?? 'percent',
      positionValue: bt.positionValue ?? 100,
      commissionPaid: 0,
    }
    this.funcs = new Map()
  }

  // ---------- node states ----------

  private getState(nodeId: number): NodeState {
    let s = this.nodeStates.get(nodeId)
    if (!s) {
      s = { barId: -1, value: null, data: null }
      this.nodeStates.set(nodeId, s)
    }
    return s
  }

  private memoized(nodeId: number, compute: () => PineValue): PineValue {
    if (this.loopDepth > 0) return compute()
    const state = this.getState(nodeId)
    if (state.barId === this.i) return state.value
    const v = compute()
    state.barId = this.i
    state.value = v
    return v
  }

  // ---------- main run ----------

  private backtestOpts: Partial<BacktestSettings> = {}
  private constVars = new Map<string, PineValue>()

  run(program: Program, opts: RuntimeOptions): void {
    this.program = program
    this.symbol = opts.symbol
    this.timeFrame = opts.timeFrame
    this.paramOverrides = opts.paramOverrides
    this.backtestOpts = opts.backtest ?? {}
    this.constVars = new Map()
    this.reset()
    if (this.n === 0) return

    // collect function definitions (hoisted)
    for (const stmt of program.stmts) {
      if (stmt.k === 'funcdef') {
        this.funcs.set(stmt.name, { __func: stmt, name: stmt.name })
      }
    }

    for (this.i = 0; this.i < this.n; this.i++) {
      this.isLastBar = this.i === this.n - 1
      this.beginBar()
      try {
        this.execBlock(program.stmts, this.globalScope!)
        this.processPendingOrders()
      } catch (e) {
        if (e instanceof PineRuntimeError || e instanceof PineSyntaxError) throw e
        const err = e as Error
        throw new PineRuntimeError(err.message || 'runtime error', this.lastLine)
      }
      this.endBar()
    }
    this.finalizeStrategy()
  }

  private lastLine = 0

  private lineOf(e: Expr): number {
    return (e as unknown as { line?: number }).line ?? this.lastLine
  }

  private beginBar() {
    this.memo.clear()
    this.lastExprValue = null
    // carry var cells
    const scope = this.globalScope!
    const carry = (s: Scope) => {
      for (const cell of s.vars.values()) {
        if (cell.isVar) {
          const prev = this.i > 0 ? cell.history[this.i - 1] ?? null : null
          cell.history[this.i] = prev
        }
      }
    }
    carry(scope)
    // carry function-site local var cells (var inside user functions)
    for (const site of this.funcSites.values()) {
      for (const cell of site.locals.values()) {
        if (cell.isVar && cell.initDone) {
          const prev = this.i > 0 ? cell.history[this.i - 1] ?? null : null
          cell.history[this.i] = prev
        }
      }
    }
    // strategy bracket processing (exits set on earlier bars)
    this.processBrackets()
  }

  private endBar() {
    // record equity for strategy
    if (this.strategy) {
      this.markEquity()
    }
  }

  // ---------- strategy backtester ----------

  private processBrackets() {
    const st = this.strategy
    if (!st || !st.position || !st.brackets) return
    const b = this.bars[this.i]
    const pos = st.position
    const br = st.brackets
    let exitPrice: number | null = null
    let reason = ''
    if (pos.side === 'long') {
      if (br.stop !== null && br.stop !== undefined && b.low <= br.stop) {
        exitPrice = b.open < br.stop ? b.open : br.stop
        reason = 'stop'
      } else if (br.limit !== null && br.limit !== undefined && b.high >= br.limit) {
        exitPrice = b.open > br.limit ? b.open : br.limit
        reason = 'limit'
      }
    } else {
      if (br.stop !== null && br.stop !== undefined && b.high >= br.stop) {
        exitPrice = b.open > br.stop ? b.open : br.stop
        reason = 'stop'
      } else if (br.limit !== null && br.limit !== undefined && b.low <= br.limit) {
        exitPrice = b.open < br.limit ? b.open : br.limit
        reason = 'limit'
      }
    }
    if (exitPrice !== null) {
      this.closePosition(exitPrice, this.i, reason)
    }
  }

  private closePosition(priceRaw: number, index: number, reason: string) {
    const st = this.strategy!
    const pos = st.position
    if (!pos) return
    // slippage: unfavorable fill on exit
    const slip = st.slippagePct / 100
    const price = pos.side === 'long' ? priceRaw * (1 - slip) : priceRaw * (1 + slip)
    const gross =
      pos.side === 'long'
        ? (price - pos.entryPrice) * pos.qty
        : (pos.entryPrice - price) * pos.qty
    const commission = ((pos.entryPrice + price) * pos.qty * st.commissionPct) / 100
    st.commissionPaid += commission
    const pnl = gross - commission
    st.cash += pnl
    st.equity = st.cash
    st.trades.push({
      side: pos.side,
      entryIndex: pos.entryIndex,
      entryTime: pos.entryTime,
      entryPrice: pos.entryPrice,
      exitIndex: index,
      exitTime: this.bars[index].time,
      exitPrice: price,
      qty: pos.qty,
      pnlQuote: pnl,
      pnlPct: ((price - pos.entryPrice) / pos.entryPrice) * 100 * (pos.side === 'long' ? 1 : -1),
      reason,
      barsHeld: index - pos.entryIndex,
    })
    st.position = null
    st.brackets = null
  }

  private openPosition(side: 'long' | 'short', id: string) {
    const st = this.strategy!
    if (st.position) {
      if (st.position.side === side) return // pyramiding not supported beyond 1
      this.closePosition(this.bars[this.i].close, this.i, 'reverse')
    }
    const priceRaw = this.bars[this.i].close
    const slip = st.slippagePct / 100
    const price = side === 'long' ? priceRaw * (1 + slip) : priceRaw * (1 - slip)
    // position sizing modes
    let qty = 0
    if (st.positionMode === 'fixed') {
      const spend = Math.min(st.positionValue, st.cash * 0.995)
      qty = spend / price
    } else if (st.positionMode === 'risk') {
      const stop = st.brackets?.stop
      if (stop !== null && stop !== undefined && Math.abs(price - stop) > 1e-12) {
        const riskAmount = (st.cash * st.positionValue) / 100
        qty = riskAmount / Math.abs(price - stop)
        const maxQty = (st.cash * 0.995) / price
        if (qty > maxQty) qty = maxQty
      } else {
        qty = (st.cash * (st.positionValue || 100) * 0.98) / (100 * price)
      }
    } else {
      const pct = st.positionValue > 0 ? Math.min(st.positionValue, 100) : 100
      qty = (st.cash * pct * 0.98) / (100 * price)
    }
    if (qty <= 0 || !Number.isFinite(qty)) return
    st.position = {
      side,
      entryPrice: price,
      qty,
      entryIndex: this.i,
      entryTime: this.bars[this.i].time,
      entryId: id,
    }
    const commission = (price * qty * st.commissionPct) / 100
    st.commissionPaid += commission
    st.cash -= commission
  }

  private processPendingOrders() {
    const st = this.strategy!
    if (st.pendingClose && st.position) {
      this.closePosition(this.bars[this.i].close, this.i, 'close')
      st.pendingClose = false
    }
    if (st.pendingEntry) {
      this.openPosition(st.pendingEntry.side, st.pendingEntry.id)
      st.pendingEntry = null
    }
  }

  private markEquity() {
    const st = this.strategy!
    let eq = st.cash
    if (st.position) {
      const mark =
        st.position.side === 'long'
          ? (this.bars[this.i].close - st.position.entryPrice) * st.position.qty
          : (st.position.entryPrice - this.bars[this.i].close) * st.position.qty
      eq += mark
    }
    st.equity = eq
    st.equityCurve[this.i] = eq
  }

  private finalizeStrategy() {
    // keep open position for reporting; equity already marked-to-market at last bar
  }

  buildStrategyReport(): StrategyReport | undefined {
    const st = this.strategy
    if (!st) return undefined
    const trades = st.trades
    const wins = trades.filter((t) => t.pnlQuote > 0).length
    const losses = trades.filter((t) => t.pnlQuote <= 0).length
    const grossWin = trades.filter((t) => t.pnlQuote > 0).reduce((a, t) => a + t.pnlQuote, 0)
    const grossLoss = Math.abs(trades.filter((t) => t.pnlQuote <= 0).reduce((a, t) => a + t.pnlQuote, 0))
    let peak = st.initialCapital
    let maxDD = 0
    for (const eq of st.equityCurve) {
      if (eq > peak) peak = eq
      const dd = ((peak - eq) / peak) * 100
      if (dd > maxDD) maxDD = dd
    }
    const finalEquity = st.equityCurve[this.n - 1] ?? st.initialCapital
    const openPos = this.strategy?.position
    // sharpe (approx annualized from per-bar returns)
    let sharpe = 0
    const rets: number[] = []
    for (let k = 1; k < st.equityCurve.length; k++) {
      const prev = st.equityCurve[k - 1]
      const cur = st.equityCurve[k]
      if (prev > 0 && Number.isFinite(cur) && Number.isFinite(prev)) rets.push(cur / prev - 1)
    }
    if (rets.length > 4) {
      const mean = rets.reduce((a, b) => a + b, 0) / rets.length
      let variance = 0
      for (const r of rets) variance += (r - mean) * (r - mean)
      variance /= rets.length
      const std = Math.sqrt(variance)
      // bars per year from bar duration
      const barMs = this.n > 1 ? (this.bars[1].time - this.bars[0].time) * 1000 : 3_600_000
      const barsPerYear = barMs > 0 ? (365 * 24 * 3600 * 1000) / barMs : 8760
      if (std > 0) sharpe = (mean / std) * Math.sqrt(barsPerYear)
    }
    // buy & hold comparison + market exposure
    const firstClose = this.bars[0]?.close ?? 0
    const lastClose = this.bars[this.n - 1]?.close ?? 0
    const buyHoldPct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0
    let barsInMarket = 0
    for (const tr of st.trades) barsInMarket += tr.barsHeld
    if (st.position) barsInMarket += this.n - st.position.entryIndex
    const exposurePct = this.n > 0 ? (barsInMarket / this.n) * 100 : 0
    return {
      initialCapital: st.initialCapital,
      finalEquity,
      netProfit: finalEquity - st.initialCapital,
      netProfitPct: ((finalEquity - st.initialCapital) / st.initialCapital) * 100,
      totalTrades: trades.length,
      wins,
      losses,
      winRate: trades.length ? (wins / trades.length) * 100 : 0,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
      maxDrawdownPct: maxDD,
      avgTradePct: trades.length ? trades.reduce((a, t) => a + t.pnlPct, 0) / trades.length : 0,
      bestTradePct: trades.length ? Math.max(...trades.map((t) => t.pnlPct)) : 0,
      worstTradePct: trades.length ? Math.min(...trades.map((t) => t.pnlPct)) : 0,
      longTrades: trades.filter((t) => t.side === 'long').length,
      shortTrades: trades.filter((t) => t.side === 'short').length,
      sharpe: Number.isFinite(sharpe) ? sharpe : 0,
      buyHoldPct,
      exposurePct,
      commissionPaid: st.commissionPaid,
      equityCurve: st.equityCurve,
      trades: [...trades],
      openPosition: openPos
        ? {
            side: openPos.side,
            entryPrice: openPos.entryPrice,
            qty: openPos.qty,
            entryIndex: openPos.entryIndex,
            unrealizedPct:
              ((this.bars[this.n - 1].close - openPos.entryPrice) / openPos.entryPrice) * 100 *
              (openPos.side === 'long' ? 1 : -1),
          }
        : null,
    }
  }

  // ---------- statement execution ----------

  private execBlock(stmts: Stmt[], scope: Scope) {
    for (const stmt of stmts) {
      this.lastLine = stmt.line
      this.execStmt(stmt, scope)
    }
  }

  private getCell(name: string, scope: Scope): VarCell | null {
    let s: Scope | null = scope
    while (s) {
      const c = s.vars.get(name)
      if (c) return c
      s = s.parent
    }
    return null
  }

  private declareCell(name: string, isVar: boolean, scope: Scope): VarCell {
    const cell: VarCell = { name, isVar, initDone: false, history: [] }
    scope.vars.set(name, cell)
    return cell
  }

  private execStmt(stmt: Stmt, scope: Scope) {
    switch (stmt.k) {
      case 'decl': {
        const s = stmt as DeclStmt
        let cell = this.getCell(s.name, scope)
        const isLocal = scope !== this.globalScope && !cell
        if (!cell) cell = this.declareCell(s.name, s.isVar, scope)
        if (isLocal) {
          // locals inside functions keep per-call-site history
          cell.isVar = s.isVar || isLocal
        }
        if (s.isVar) {
          if (!cell.initDone) {
            cell.history[this.i] = this.evalExpr(s.expr, scope)
            cell.initDone = true
          }
          // else carried at beginBar
        } else {
          if (cell.initDone && scope === this.globalScope && cell.history[this.i] !== undefined) {
            // re-declaration of plain var on same bar (e.g. loop) — overwrite
          }
          cell.history[this.i] = this.evalExpr(s.expr, scope)
        }
        // track constants (inputs, literals) so request.security expressions can inline them
        if (scope === this.globalScope && this.isStaticExpr(s.expr)) {
          this.constVars.set(s.name, cell.history[this.i])
        }
        break
      }
      case 'reassign': {
        const s = stmt as ReassignStmt
        const cell = this.getCell(s.name, scope)
        if (!cell) {
          throw new PineRuntimeError(`undeclared identifier '${s.name}'`, s.line)
        }
        cell.history[this.i] = this.evalExpr(s.expr, scope)
        break
      }
      case 'tupleDecl': {
        const s = stmt as TupleDeclStmt
        const v = this.evalExpr(s.expr, scope)
        if (Array.isArray(v)) {
          s.names.forEach((name, idx) => {
            let cell = this.getCell(name, scope)
            if (!cell) cell = this.declareCell(name, s.isVar, scope)
            cell.history[this.i] = v[idx] ?? null
          })
        } else {
          s.names.forEach((name) => {
            let cell = this.getCell(name, scope)
            if (!cell) cell = this.declareCell(name, s.isVar, scope)
            cell.history[this.i] = null
          })
        }
        break
      }
      case 'exprstmt': {
        const s = stmt as ExprStmt
        this.lastExprValue = this.evalExpr(s.expr, scope)
        break
      }
      case 'if': {
        this.execIf(stmt as IfStmt, scope)
        break
      }
      case 'for': {
        this.execFor(stmt as ForStmt, scope)
        break
      }
      case 'funcdef': {
        const s = stmt as FuncDefStmt
        this.funcs.set(s.name, { __func: s, name: s.name })
        break
      }
    }
  }

  private execIf(stmt: IfStmt, scope: Scope) {
    for (const branch of stmt.branches) {
      if (branch.cond === null) {
        const blockScope: Scope = { vars: new Map(), parent: scope }
        this.execBlock(branch.body, blockScope)
        return
      }
      const cond = this.evalExpr(branch.cond, scope)
      if (cond === true) {
        const blockScope: Scope = { vars: new Map(), parent: scope }
        this.execBlock(branch.body, blockScope)
        return
      }
    }
  }

  private execFor(stmt: ForStmt, scope: Scope) {
    const from = this.evalExpr(stmt.from, scope) as number
    const to = this.evalExpr(stmt.to, scope) as number
    const step = stmt.step ? (this.evalExpr(stmt.step, scope) as number) : from <= to ? 1 : -1
    if (from === null || to === null || step === null || step === 0) return
    let cell = this.getCell(stmt.loopVar, scope)
    if (!cell) cell = this.declareCell(stmt.loopVar, false, scope)
    this.loopDepth++
    try {
      if (step > 0) {
        for (let v = from; v <= to; v++) {
          cell.history[this.i] = v
          const blockScope: Scope = { vars: new Map(), parent: scope }
          this.execBlock(stmt.body, blockScope)
        }
      } else {
        for (let v = from; v >= to; v--) {
          cell.history[this.i] = v
          const blockScope: Scope = { vars: new Map(), parent: scope }
          this.execBlock(stmt.body, blockScope)
        }
      }
    } finally {
      this.loopDepth--
    }
  }

  // ---------- expression evaluation ----------

  evalExpr(expr: Expr, scope: Scope): PineValue {
    if ((expr as unknown as { k?: string }).k === 'ifexpr') {
      return this.evalIfExpr(expr as unknown as IfExpr, scope)
    }
    switch (expr.k) {
      case 'num':
        return expr.v
      case 'str':
        return expr.v
      case 'color':
        return hexToColor(expr.v)
      case 'bool':
        return expr.v
      case 'na':
        return null
      case 'ident':
        return this.readIdent(expr, scope)
      case 'member':
        return this.readMember(expr, scope)
      case 'bin':
        return this.evalBin(expr, scope)
      case 'un':
        return this.evalUn(expr, scope)
      case 'tern':
        return this.evalTern(expr, scope)
      case 'arr': {
        // tuple/array literal — each item evaluated per bar
        return (expr as ArrExpr).items.map((it) => this.evalExpr(it, scope))
      }
      case 'index':
        return this.evalIndex(expr, scope)
      case 'call':
        return this.evalCall(expr, scope)
      default:
        throw new PineRuntimeError('unknown expression kind', this.lastLine)
    }
  }

  private evalIfExpr(expr: IfExpr, scope: Scope): PineValue {
    return this.memoized(expr.id, () => {
      const saved = this.lastExprValue
      this.execIf(expr.stmt, scope)
      const v = this.lastExprValue
      this.lastExprValue = saved
      return v
    })
  }

  private readIdent(expr: IdentExpr, scope: Scope): PineValue {
    const cell = this.getCell(expr.name, scope)
    if (cell) {
      const cur = cell.history[this.i]
      if (cur !== undefined) return cur
      if (this.i > 0) return cell.history[this.i - 1] ?? null
      return null
    }
    // function reference
    const fn = this.funcs.get(expr.name)
    if (fn) return fn
    // builtin series
    if (SOURCE_SERIES[expr.name]) {
      return this.barSource(expr.name)
    }
    if (expr.name === 'bar_index') return this.i
    if (expr.name === 'last_bar_index') return this.n - 1
    if (expr.name === 'na') return null
    if (expr.name === 'time') return this.bars[this.i].time
    if (expr.name === 'time_close') return this.bars[this.i].time
    if (expr.name === 'year') return new Date(this.bars[this.i].time * 1000).getUTCFullYear()
    if (expr.name === 'month') return new Date(this.bars[this.i].time * 1000).getUTCMonth() + 1
    if (expr.name === 'dayofmonth') return new Date(this.bars[this.i].time * 1000).getUTCDate()
    if (expr.name === 'dayofweek') return new Date(this.bars[this.i].time * 1000).getUTCDay() + 1
    if (expr.name === 'hour') return new Date(this.bars[this.i].time * 1000).getUTCHours()
    if (expr.name === 'minute') return new Date(this.bars[this.i].time * 1000).getUTCMinutes()
    if (expr.name === 'tr') return this.i === 0 ? this.bars[0].high - this.bars[0].low : this.trVal()
    // barstate
    if (expr.name === 'barstate') return 'barstate'
    if (expr.name === 'syminfo') return 'syminfo'
    if (COLOR_CONSTS[expr.name]) return hexToColor(COLOR_CONSTS[expr.name])
    if (NAME_CONSTS[expr.name] !== undefined) return NAME_CONSTS[expr.name]
    // prefixed namespaces used as bare ident (e.g. location used with member below)
    if (PREFIXED_NS[expr.name]) return PREFIXED_NS[expr.name]
    throw new PineRuntimeError(`undeclared identifier '${expr.name}'`, this.lineOf(expr))
  }

  private trVal(): number {
    const b = this.bars[this.i]
    const pc = this.bars[this.i - 1].close
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
  }

  private barSource(name: string): number | null {
    const b = this.bars[this.i]
    if (!b) return null
    switch (name) {
      case 'open':
        return b.open
      case 'high':
        return b.high
      case 'low':
        return b.low
      case 'close':
        return b.close
      case 'volume':
        return b.volume
      case 'hl2':
        return (b.high + b.low) / 2
      case 'hlc3':
        return (b.high + b.low + b.close) / 3
      case 'ohlc4':
        return (b.open + b.high + b.low + b.close) / 4
    }
    return null
  }

  private sourceArray(name: string): (number | null)[] {
    return this.bars.map((b) => {
      switch (name) {
        case 'open':
          return b.open
        case 'high':
          return b.high
        case 'low':
          return b.low
        case 'close':
          return b.close
        case 'volume':
          return b.volume
        case 'hl2':
          return (b.high + b.low) / 2
        case 'hlc3':
          return (b.high + b.low + b.close) / 3
        case 'ohlc4':
          return (b.open + b.high + b.low + b.close) / 4
      }
      return null
    })
  }

  private readMember(expr: MemberExpr, scope: Scope): PineValue {
    // namespace constants & zero-arg builtins: ta.vwap, ta.tr, color.r ...
    if (expr.obj.k === 'ident') {
      const ns = (expr.obj as IdentExpr).name
      if (ns === 'ta') {
        const fn = NS_TA[expr.name]
        if (fn) {
          return this.callBuiltin(fn, { k: 'call', callee: expr, args: [], id: expr.id }, scope)
        }
      }
      if (ns === 'color' && COLOR_CONSTS[expr.name]) {
        return hexToColor(COLOR_CONSTS[expr.name])
      }
      if (ns === 'color' && ['r', 'g', 'b', 't'].includes(expr.name)) {
        return expr.name // function access handled in call
      }
      if (ns === 'barstate') {
        switch (expr.name) {
          case 'islast':
            return this.i === this.n - 1
          case 'isfirst':
            return this.i === 0
          case 'isnew':
            return this.i === 0
          case 'isconfirmed':
            return true
          case 'isrealtime':
            return false
          case 'ishistory':
            return true
        }
      }
      if (ns === 'syminfo') {
        if (expr.name === 'ticker' || expr.name === 'tickerid' || expr.name === 'prefix')
          return this.symbol
        if (expr.name === 'currency') return 'USD'
        if (expr.name === 'type') return 'crypto'
        if (expr.name === 'mintick') return 0.01
      }
      if (ns === 'strategy') {
        const st = this.strategy
        if (!st) return null
        if (expr.name === 'position_avg_price') return st.position?.entryPrice ?? null
        if (expr.name === 'position_size') return st.position ? (st.position.side === 'long' ? st.position.qty : -st.position.qty) : 0
        if (expr.name === 'equity') return st.equity ?? 0
        if (expr.name === 'netprofit') return (st.equity ?? st.initialCapital) - st.initialCapital
        if (expr.name === 'opentrades') return st.position ? 1 : 0
        if (expr.name === 'closedtrades') return st.trades.length ?? 0
      }
      if (PREFIXED_NS[ns]) {
        // constants like plot.style_line, shape.triangleup, location.abovebar, size.small
        return `${ns}.${expr.name}`
      }
      if (NAME_CONSTS[`${ns}.${expr.name}`] !== undefined) {
        return NAME_CONSTS[`${ns}.${expr.name}`]
      }
      // input.source default values e.g. close passed by ident
    }
    // generic member access on objects (rare in our subset)
    const obj = this.evalExpr(expr.obj, scope)
    if (obj !== null && typeof obj === 'object' && !Array.isArray(obj)) {
      const rec = obj as unknown as Record<string, PineValue>
      if (expr.name in rec) return rec[expr.name]
    }
    throw new PineRuntimeError(`unknown member '${expr.name}'`, this.lineOf(expr))
  }

  private evalBin(expr: BinExpr, scope: Scope): PineValue {
    return this.memoized(expr.id, () => {
      const op = expr.op
      if (op === 'and') {
        const l = this.evalExpr(expr.l, scope)
        if (l !== true) return false
        return this.evalExpr(expr.r, scope) === true
      }
      if (op === 'or') {
        const l = this.evalExpr(expr.l, scope)
        if (l === true) return true
        return this.evalExpr(expr.r, scope) === true
      }
      const l = this.evalExpr(expr.l, scope)
      const r = this.evalExpr(expr.r, scope)
      switch (op) {
        case '==': {
          if (l === null || r === null) return false
          return looseEq(l, r)
        }
        case '!=': {
          if (l === null || r === null) return true
          return !looseEq(l, r)
        }
        case '<':
        case '<=':
        case '>':
        case '>=': {
          const ln = typeof l === 'number' ? l : typeof l === 'boolean' ? (l ? 1 : 0) : null
          const rn = typeof r === 'number' ? r : typeof r === 'boolean' ? (r ? 1 : 0) : null
          if (ln === null || rn === null) return false
          if (op === '<') return ln < rn
          if (op === '<=') return ln <= rn
          if (op === '>') return ln > rn
          return ln >= rn
        }
        case '+': {
          if (typeof l === 'string' || typeof r === 'string') {
            if (l === null || r === null) return null
            return stringify(l) + stringify(r)
          }
          const ln = numOr(l)
          const rn = numOr(r)
          if (ln === null || rn === null) return null
          return ln + rn
        }
        case '-': {
          const ln = numOr(l)
          const rn = numOr(r)
          if (ln === null || rn === null) return null
          return ln - rn
        }
        case '*': {
          const ln = numOr(l)
          const rn = numOr(r)
          if (ln === null || rn === null) return null
          return ln * rn
        }
        case '/': {
          const ln = numOr(l)
          const rn = numOr(r)
          if (ln === null || rn === null || rn === 0) return null
          return ln / rn
        }
        case '%': {
          const ln = numOr(l)
          const rn = numOr(r)
          if (ln === null || rn === null || rn === 0) return null
          return ln % rn
        }
      }
      throw new PineRuntimeError(`unknown operator '${op}'`, this.lineOf(expr))
    })
  }

  private evalUn(expr: UnExpr, scope: Scope): PineValue {
    return this.memoized(expr.id, () => {
      const v = this.evalExpr(expr.e, scope)
      if (expr.op === 'not') return v !== true
      const n = numOr(v)
      return n === null ? null : -n
    })
  }

  private evalTern(expr: TernExpr, scope: Scope): PineValue {
    return this.memoized(expr.id, () => {
      const c = this.evalExpr(expr.c, scope)
      return c === true ? this.evalExpr(expr.a, scope) : this.evalExpr(expr.b, scope)
    })
  }

  private evalIndex(expr: IndexExpr, scope: Scope): PineValue {
    return this.memoized(expr.id, () => {
      const idxVal = this.evalExpr(expr.idx, scope)
      const idx = typeof idxVal === 'number' ? Math.round(idxVal) : null
      if (idx === null || idx < 0) return null

      // history of a variable
      if (expr.obj.k === 'ident') {
        const name = (expr.obj as IdentExpr).name
        const cell = this.getCell(name, scope)
        if (cell) {
          const v = cell.history[this.i - idx]
          return v === undefined ? null : v
        }
        if (SOURCE_SERIES[name]) {
          const j = this.i - idx
          if (j < 0) return null
          const b = this.bars[j]
          if (!b) return null
          return this.sourceAt(b, name)
        }
        if (name === 'bar_index') return this.i - idx
        if (name === 'time') {
          const j = this.i - idx
          return j >= 0 && this.bars[j] ? this.bars[j].time : null
        }
        if (name === 'tr') {
          const j = this.i - idx
          if (j <= 0) return null
          const b = this.bars[j]
          const pc = this.bars[j - 1].close
          return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
        }
        if (name === 'barstate') return null
      }

      // member series e.g. strategy.equity[1] — not supported, fall through
      if (expr.obj.k === 'member') {
        const m = expr.obj as MemberExpr
        if (m.obj.k === 'ident' && SOURCE_SERIES[(m.obj as IdentExpr).name] && m.name === undefined) {
          return null
        }
      }

      // generic expression history: ring buffer keyed by node
      const state = this.getState(expr.id)
      if (!state.data) state.data = { buf: [] as PineValue[] }
      const d = state.data as { buf: PineValue[] }
      // evaluate obj for current bar (memoized internally), push
      const v = this.evalExpr(expr.obj, scope)
      d.buf.push(v)
      if (d.buf.length > 500) d.buf.shift()
      const j = d.buf.length - 1 - idx
      if (j < 0) return null
      return d.buf[j]
    })
  }

  private sourceAt(b: Bar, name: string): number | null {
    switch (name) {
      case 'open':
        return b.open
      case 'high':
        return b.high
      case 'low':
        return b.low
      case 'close':
        return b.close
      case 'volume':
        return b.volume
      case 'hl2':
        return (b.high + b.low) / 2
      case 'hlc3':
        return (b.high + b.low + b.close) / 3
      case 'ohlc4':
        return (b.open + b.high + b.low + b.close) / 4
    }
    return null
  }

  // ---------- calls ----------

  private evalCall(expr: CallExpr, scope: Scope): PineValue {
    return this.memoized(expr.id, () => {
      const callee = expr.callee

      // user function call: f(args)
      if (callee.k === 'ident') {
        const fn = this.funcs.get((callee as IdentExpr).name)
        if (fn) return this.callUserFunction(fn, expr, scope)
      }

      if (callee.k === 'member') {
        const m = callee as MemberExpr
        if (m.obj.k === 'ident') {
          const ns = (m.obj as IdentExpr).name
          const name = m.name
          // user function via namespace? no
          if (ns === 'ta') {
            const fn = NS_TA[name]
            if (!fn) throw new PineRuntimeError(`unknown function ta.${name}`, this.lineOf(expr))
            return this.callBuiltin(fn, expr, scope)
          }
          if (ns === 'math') {
            const fn = NS_MATH[name]
            if (!fn) throw new PineRuntimeError(`unknown function math.${name}`, this.lineOf(expr))
            return this.callBuiltin(fn, expr, scope)
          }
          if (ns === 'str') {
            const fn = NS_STR[name]
            if (!fn) throw new PineRuntimeError(`unknown function str.${name}`, this.lineOf(expr))
            return this.callBuiltin(fn, expr, scope)
          }
          if (ns === 'color') {
            const fn = NS_COLOR[name]
            if (!fn) throw new PineRuntimeError(`unknown function color.${name}`, this.lineOf(expr))
            return this.callBuiltin(fn, expr, scope)
          }
          if (ns === 'input') {
            const fn = NS_INPUT[name] ?? NS_INPUT.int
            return this.callBuiltin(fn, expr, scope)
          }
          if (ns === 'strategy') {
            return this.callStrategyMethod(name, expr, scope)
          }
          if (ns === 'request') {
            return this.evalRequestSecurity(name, expr, scope)
          }
        }
      }

      const topFn = TOPLEVEL[callee.k === 'ident' ? (callee as IdentExpr).name : '']
      if (topFn) return this.callBuiltin(topFn, expr, scope)

      throw new PineRuntimeError('unknown function call', this.lineOf(expr))
    })
  }

  private evalArgs(expr: CallExpr, scope: Scope): BuiltinArg[] {
    return expr.args.map((a) => ({ name: a.name, value: this.evalExpr(a.expr, scope), node: a.expr }))
  }

  private makeCtx(expr: CallExpr, args: BuiltinArg[]): BuiltinCtx {
    const rtApi = this as unknown as import('./types').RtApi
    const findArg = (pos: number, name?: string): BuiltinArg | undefined => {
      if (name) {
        const named = args.find((a) => a.name === name)
        if (named) return named
      }
      return args[pos]
    }
    const ctx: BuiltinCtx = {
      rt: rtApi,
      node: expr,
      state: this.getState(expr.id),
      args,
      raw: (pos, name) => {
        const a = findArg(pos, name)
        return a ? a.value : null
      },
      num: (pos, name, def) => {
        const a = findArg(pos, name)
        if (!a) return def ?? null
        const v = numOr(a.value)
        return v === null ? (def ?? null) : v
      },
      int: (pos, name, def) => {
        const a = findArg(pos, name)
        if (!a) return def ?? null
        const v = numOr(a.value)
        return v === null ? (def ?? null) : Math.round(v)
      },
      bool: (pos, name, def) => {
        const a = findArg(pos, name)
        if (!a) return def ?? null
        if (a.value === true) return true
        if (a.value === false || a.value === null) return false
        return Boolean(a.value)
      },
      str: (pos, name, def) => {
        const a = findArg(pos, name)
        if (!a || a.value === null) return def ?? null
        return stringify(a.value)
      },
      color: (pos, name, def) => {
        const a = findArg(pos, name)
        if (!a || a.value === null) return def ? hexToColor(def) : null
        return toColor(a.value)
      },
      named: (name) => args.find((a) => a.name === name),
      has: (pos, name) => {
        const a = findArg(pos, name)
        return a !== undefined && a.value !== null
      },
    }
    return ctx
  }

  private callBuiltin(fn: BuiltinFn, expr: CallExpr, scope: Scope): PineValue {
    const args = this.evalArgs(expr, scope)
    const ctx = this.makeCtx(expr, args)
    return fn(ctx)
  }

  private callStrategyMethod(name: string, expr: CallExpr, scope: Scope): PineValue {
    const st = this.strategy!
    const args = this.evalArgs(expr, scope)
    const ctx = this.makeCtx(expr, args)

    if (name === 'entry' || name === 'order') {
      const id = ctx.str(0, undefined, 'Long')
      const dir = ctx.raw(1)
      const side: 'long' | 'short' = dir === 'short' ? 'short' : 'long'
      st.pendingEntry = { id: id ?? 'Long', side, qty: null }
      return null
    }
    if (name === 'close' || name === 'close_all') {
      st.pendingClose = true
      return null
    }
    if (name === 'exit') {
      const stop = ctx.num(2, 'stop')
      const limit = ctx.num(3, 'limit')
      st.brackets = {
        stop: stop ?? undefined,
        limit: limit ?? undefined,
        fromId: ctx.str(1, 'from_entry') ?? undefined,
      }
      return null
    }
    if (name === 'cancel' || name === 'cancel_all') return null
    return null
  }

  // ---------- request.security (MTF) ----------

  /** true when the expression is a compile-time constant (inputs, literals, const arithmetic) */
  private isStaticExpr(e: unknown): boolean {
    if (!e || typeof e !== 'object') return false
    const node = e as Record<string, unknown>
    switch (node.k) {
      case 'num':
      case 'str':
      case 'bool':
      case 'color':
      case 'na':
        return true
      case 'ident':
        return this.constVars.has(node.name as string)
      case 'call': {
        const callee = node.callee as { k?: string; obj?: { k?: string; name?: string }; name?: string } | undefined
        return callee?.k === 'member' && (callee.obj as { k?: string })?.k === 'ident' && callee.obj?.name === 'input'
      }
      case 'member':
        return false
      case 'bin':
      case 'un':
      case 'tern': {
        const vals = ['l', 'r', 'e', 'c', 'a', 'b'].map((key) => node[key]).filter((v) => v !== undefined)
        return vals.every((v) => this.isStaticExpr(v))
      }
      default:
        return false
    }
  }

  /** Serialize an expression AST back to source so it can run inside a sub-runtime */
  private exprToSource(e: Expr): string {
    switch (e.k) {
      case 'num':
        return String(e.v)
      case 'str':
        return JSON.stringify(e.v)
      case 'color':
        return e.v
      case 'bool':
        return e.v ? 'true' : 'false'
      case 'na':
        return 'na'
      case 'ident': {
        if (this.constVars.has(e.name)) {
          const v = this.constVars.get(e.name)
          if (typeof v === 'string') return JSON.stringify(v)
          if (typeof v === 'boolean') return v ? 'true' : 'false'
          if (typeof v === 'number') return String(v)
        }
        return e.name
      }
      case 'member':
        return `${this.exprToSource(e.obj)}.${e.name}`
      case 'bin':
        return `${this.exprToSource(e.l)} ${e.op} ${this.exprToSource(e.r)}`
      case 'un':
        return e.op === 'not' ? `not ${this.exprToSource(e.e)}` : `${e.op}${this.exprToSource(e.e)}`
      case 'tern':
        return `${this.exprToSource(e.c)} ? ${this.exprToSource(e.a)} : ${this.exprToSource(e.b)}`
      case 'index':
        return `${this.exprToSource(e.obj)}[${this.exprToSource(e.idx)}]`
      case 'arr':
        return `[${e.items.map((it) => this.exprToSource(it)).join(', ')}]`
      case 'call': {
        const callee = e.callee as IdentExpr | MemberExpr
        let cs: string
        if (callee.k === 'ident') cs = callee.name
        else if (callee.k === 'member') cs = `${this.exprToSource(callee.obj)}.${callee.name}`
        else cs = this.exprToSource(callee)
        const args = e.args
          .map((a) => (a.name ? `${a.name}=${this.exprToSource(a.expr)}` : this.exprToSource(a.expr)))
          .join(', ')
        return `${cs}(${args})`
      }
      default:
        return 'na'
    }
  }

  private tfDurationMs(tf: string): number {
    return TF_MS[tf] ?? TF_MS[String(tf).replace('D', 'd')] ?? 3_600_000
  }

  /** Aggregate chart bars into a higher timeframe */
  private resampleBars(bars: Bar[], tf: string): Bar[] {
    const dur = this.tfDurationMs(tf)
    const out: Bar[] = []
    let cur: Bar | null = null
    let curStart = -1
    for (const b of bars) {
      const start = Math.floor((b.time * 1000) / dur) * dur
      if (cur && start === curStart) {
        cur.high = Math.max(cur.high, b.high)
        cur.low = Math.min(cur.low, b.low)
        cur.close = b.close
        cur.volume += b.volume
      } else {
        if (cur) out.push(cur)
        curStart = start
        cur = { time: start / 1000, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }
      }
    }
    if (cur) out.push(cur)
    return out
  }

  /**
   * request.security(symbol, timeframe, expression)
   * Supported: same symbol, timeframe >= chart timeframe. Each chart bar receives
   * the value of the last CONFIRMED higher-timeframe bar (barmerge.lookahead_off).
   */
  private evalRequestSecurity(name: string, expr: CallExpr, scope: Scope): PineValue {
    if (name !== 'security' && name !== 'security_lower_tf') {
      throw new PineRuntimeError(`request.${name} is not supported`, this.lineOf(expr))
    }
    if (name === 'security_lower_tf') return null
    return this.memoized(expr.id, () => {
      const state = this.getState(expr.id)
      if (state.data && (state.data as { aligned?: PineValue[] }).aligned) {
        const aligned = (state.data as { aligned: PineValue[] }).aligned
        return aligned[this.i] ?? null
      }
      // evaluate only the symbol/timeframe args — never the expression (it runs in the sub-runtime)
      const symbolArg = expr.args[0] ? this.evalExpr(expr.args[0].expr, scope) : null
      const tfArg = expr.args[1] ? this.evalExpr(expr.args[1].expr, scope) : null
      const exprArg = expr.args[2]?.expr
      if (!exprArg) return null
      const symStr = typeof symbolArg === 'string' ? symbolArg : this.symbol
      if (symStr !== this.symbol && symStr !== 'syminfo.tickerid') {
        // cross-symbol data is not available offline — documented limitation
        return null
      }
      const tf = typeof tfArg === 'string' ? tfArg : this.timeFrame
      const chartDur = this.tfDurationMs(this.timeFrame)
      const secDur = this.tfDurationMs(tf)
      if (secDur < chartDur) {
        // lower timeframe not supported in offline mode
        return null
      }
      const srcBars = secDur === chartDur ? this.bars : this.resampleBars(this.bars, tf)
      // run the expression inside a fresh sub-runtime on the (possibly resampled) series
      const subCode = `//@version=5\nindicator("security")\n_sec = ${this.exprToSource(exprArg)}`
      let subSeries: PineValue[] = []
      try {
        const subProgram = parse(subCode)
        const subRt = new PineRuntime()
        subRt.loadBars(srcBars)
        subRt.run(subProgram, { symbol: this.symbol, timeFrame: tf, paramOverrides: this.paramOverrides })
        subSeries = subRt.getGlobalVarSeries('_sec')
      } catch (e) {
        throw new PineRuntimeError(
          `request.security: ${(e as Error).message} — the expression must be self-contained`,
          this.lineOf(expr)
        )
      }
      // align: chart bar i receives the last confirmed HTF bar value
      const aligned: PineValue[] = new Array(this.n).fill(null)
      let j = 0
      for (let i = 0; i < this.n; i++) {
        const closeAt = (this.bars[i].time + Math.round(chartDur / 1000))
        while (j < srcBars.length && srcBars[j].time + Math.round(secDur / 1000) <= closeAt) {
          j++
        }
        const use = j - 1
        if (use >= 0) aligned[i] = subSeries[use] ?? null
      }
      state.data = { aligned }
      return aligned[this.i] ?? null
    })
  }

  /** read the per-bar history of a global variable (used by request.security + debug) */
  getGlobalVarSeries(name: string): PineValue[] {
    const cell = this.globalScope?.vars.get(name)
    if (!cell) return []
    return cell.history.map((v) => (v === undefined ? null : v))
  }

  /** export global numeric variables for the debug panel */
  getGlobalVars(): DebugVar[] {
    const out: DebugVar[] = []
    if (!this.globalScope) return out
    const start = Math.max(0, this.n - 400)
    for (const [name, cell] of this.globalScope.vars) {
      const series: (number | null)[] = []
      let last: PineValue = null
      for (let i = start; i < this.n; i++) {
        const v = cell.history[i]
        if (v !== undefined) last = v
        series.push(typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : null)
      }
      out.push({ name, isVar: cell.isVar, last, series })
    }
    return out
  }

  private callUserFunction(fn: FuncRef, expr: CallExpr, scope: Scope): PineValue {
    const def = fn.__func

    if (this.callStackDepth > 32) {
      throw new PineRuntimeError('maximum function call depth exceeded', this.lineOf(expr))
    }

    const site = this.getFuncSite(expr.id)
    const isStateful = functionIsStateful(def)

    // stateful functions persist their locals across bars (per call site);
    // pure functions get a fresh scope on every call
    const varsMap = isStateful ? site.locals : new Map<string, VarCell>()
    const localScope: Scope = { vars: varsMap, parent: scope }

    // bind params
    const argVals = expr.args.map((a) => this.evalExpr(a.expr, scope))
    def.params.forEach((p, idx) => {
      let cell = varsMap.get(p)
      if (!cell) {
        cell = { name: p, isVar: isStateful, initDone: true, history: [] }
        varsMap.set(p, cell)
      }
      cell.history[this.i] = argVals[idx] ?? null
    })

    this.callStackDepth++
    try {
      const saved = this.lastExprValue
      this.execBlock(def.body, localScope)
      const v = this.lastExprValue
      this.lastExprValue = saved
      if (def.ret !== null) return this.evalExpr(def.ret, localScope)
      return v
    } finally {
      this.callStackDepth--
    }
  }

  private getFuncSite(nodeId: number): FuncSiteState {
    let s = this.funcSites.get(nodeId)
    if (!s) {
      s = { locals: new Map() }
      this.funcSites.set(nodeId, s)
    }
    return s
  }

  // ---------- utilities ----------

  getSourceRefSeries(ref: SourceRef): (number | null)[] {
    return this.sourceArray(ref.__source)
  }
}

// ---------- helpers ----------

function numOr(v: PineValue): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  return null
}

function stringify(v: PineValue): string {
  if (v === null) return 'na'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (isColor(v)) return colorToCss(v)
  return String(v)
}

function looseEq(l: PineValue, r: PineValue): boolean {
  if (typeof l === 'number' && typeof r === 'number') return l === r
  if (typeof l === 'boolean' || typeof r === 'boolean') return Boolean(l) === Boolean(r)
  if (typeof l === 'string' && typeof r === 'string') return l === r
  if (isColor(l) && isColor(r)) return colorToCss(l) === colorToCss(r)
  if (typeof l === 'object' && typeof r === 'object' && l !== null && r !== null) {
    return l === r
  }
  return l === r
}

function functionIsStateful(def: FuncDefStmt): boolean {
  // a function is stateful if it calls ta.* / any function or uses history indexing
  const visit = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false
    const rec = node as Record<string, unknown>
    if (rec.k === 'call' || rec.k === 'index') return true
    for (const key of Object.keys(rec)) {
      const v = rec[key]
      if (Array.isArray(v)) {
        for (const item of v) if (visit(item)) return true
      } else if (v && typeof v === 'object') {
        if (visit(v)) return true
      }
    }
    return false
  }
  if (def.ret && visit(def.ret)) return true
  return def.body.some((s) => visit(s))
}

// ---------- public API ----------

export function runPineScript(
  code: string,
  bars: Bar[],
  options: {
    symbol?: string
    timeFrame?: string
    paramOverrides?: Record<number, number | boolean | string>
    backtest?: Partial<BacktestSettings>
    debug?: boolean
  } = {}
): RunResult {
  const t0 = Date.now()
  const rt = new PineRuntime()
  rt.loadBars(bars)
  const result: RunResult = {
    ok: false,
    meta: rt.meta,
    bars: bars.length,
    plots: [],
    shapes: [],
    hlines: [],
    bgcolors: [],
    barcolors: [],
    fills: [],
    alertConditions: [],
    inputs: [],
    firedAlerts: [],
    runtimeMs: 0,
  }
  try {
    const program = parse(code)
    rt.run(program, {
      symbol: options.symbol ?? 'BTCUSDT',
      timeFrame: options.timeFrame ?? '1h',
      paramOverrides: options.paramOverrides ?? {},
      backtest: options.backtest,
    })
    result.ok = true
    result.meta = rt.meta
    result.plots = rt.plots
    result.shapes = rt.shapes
    result.hlines = rt.hlines
    result.bgcolors = rt.bgcolors
    result.barcolors = rt.barcolors
    result.fills = rt.fills
    result.alertConditions = rt.alertConditions
    result.inputs = rt.inputs
    result.firedAlerts = rt.firedAlerts
    if (rt.meta.kind === 'strategy') {
      result.strategy = rt.buildStrategyReport()
    }
    if (options.debug) {
      result.debugVars = rt.getGlobalVars()
    }
  } catch (e) {
    if (e instanceof PineSyntaxError || e instanceof PineRuntimeError) {
      result.error = { message: e.message, line: e.line }
    } else {
      const err = e as Error
      result.error = { message: err.message || 'unknown error', line: 0 }
    }
  }
  result.runtimeMs = Date.now() - t0
  return result
}

// Quick parse-only validation (syntax check)
export function validatePineScript(code: string): { ok: boolean; error?: { message: string; line: number } } {
  try {
    parse(code)
    return { ok: true }
  } catch (e) {
    if (e instanceof PineSyntaxError) return { ok: false, error: { message: e.message, line: e.line } }
    const err = e as Error
    return { ok: false, error: { message: err.message, line: 0 } }
  }
}

export { PineSyntaxError } from './lexer'
export type { Program, Expr, Stmt } from './parser'

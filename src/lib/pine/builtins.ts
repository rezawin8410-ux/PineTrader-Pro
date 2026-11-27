// Pine Script engine — builtin functions (ta.*, math.*, str.*, color.*, input.*, strategy.*)
// All ta.* functions are incremental: they keep per-call-site state and receive
// one scalar value per bar, exactly like Pine's bar-by-bar execution model.

import {
  BuiltinCtx,
  BuiltinFn,
  PineValue,
  PineColor,
  hexToColor,
  colorToCss,
  isColor,
  toColor,
  PlotHandle,
  InputDesc,
  InputKind,
} from './types'

// ---------- helpers ----------

function na(v: PineValue | undefined): boolean {
  return v === null || v === undefined
}

function numVal(v: PineValue): number | null {
  if (na(v)) return null
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  return null
}

function pushWindow(w: number[], v: number | null, len: number, sumRef?: { sum: number }) {
  if (len <= 0) return
  if (v !== null) {
    w.push(v)
    if (sumRef) sumRef.sum += v
  } else {
    w.push(NaN)
  }
  if (w.length > len) {
    const out = w.shift()
    if (sumRef && out !== undefined && !isNaN(out)) sumRef.sum -= out
  }
}

function windowMean(w: number[]): number | null {
  if (w.length === 0 || w.some((x) => isNaN(x))) return null
  let s = 0
  for (const x of w) s += x
  return s / w.length
}

function windowHas(w: number[], len: number): boolean {
  return w.length >= len && !w.some((x) => isNaN(x))
}

// ---------- ta.* ----------

function taSma(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = ctx.int(1, undefined, 14) ?? 14
  if (!ctx.state.data) ctx.state.data = { win: [] as number[] }
  const d = ctx.state.data as { win: number[] }
  if (src === null) return null
  pushWindow(d.win, src, len)
  if (d.win.length < len) return null
  return windowMean(d.win)
}

function taEma(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
  if (!ctx.state.data) ctx.state.data = { prev: null as number | null }
  const d = ctx.state.data as { prev: number | null }
  if (src === null) return d.prev
  const alpha = 2 / (len + 1)
  if (d.prev === null) d.prev = src
  else d.prev = alpha * src + (1 - alpha) * d.prev
  return d.prev
}

function taRma(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
  if (!ctx.state.data) ctx.state.data = { prev: null as number | null }
  const d = ctx.state.data as { prev: number | null }
  if (src === null) return d.prev
  const alpha = 1 / len
  if (d.prev === null) d.prev = src
  else d.prev = alpha * src + (1 - alpha) * d.prev
  return d.prev
}

function taWma(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
  if (!ctx.state.data) ctx.state.data = { win: [] as number[] }
  const d = ctx.state.data as { win: number[] }
  if (src === null) return null
  pushWindow(d.win, src, len)
  if (d.win.length < len || d.win.some((x) => isNaN(x))) return null
  let denom = 0
  let numer = 0
  for (let k = 0; k < len; k++) {
    const w = k + 1
    denom += w
    numer += d.win[k] * w
  }
  return numer / denom
}

function taHma(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
  if (!ctx.state.data) {
    ctx.state.data = {
      half: [] as number[],
      full: [] as number[],
      diffWin: [] as number[],
    }
  }
  const d = ctx.state.data as { half: number[]; full: number[]; diffWin: number[] }
  if (src === null) return null
  pushWindow(d.half, src, Math.max(1, Math.round(len / 2)))
  pushWindow(d.full, src, len)
  if (!windowHas(d.half, Math.max(1, Math.round(len / 2))) || !windowHas(d.full, len)) return null
  const whalf = windowMean(d.half)!
  const wfull = windowMean(d.full)!
  const diff = 2 * whalf - wfull
  pushWindow(d.diffWin, diff, Math.max(1, Math.round(Math.sqrt(len))))
  if (!windowHas(d.diffWin, Math.max(1, Math.round(Math.sqrt(len))))) return null
  // wma of diff window
  const n = d.diffWin.length
  let denom = 0
  let numer = 0
  for (let k = 0; k < n; k++) {
    denom += k + 1
    numer += d.diffWin[k] * (k + 1)
  }
  return numer / denom
}

function taVwma(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const vol = ctx.num(1, undefined, ctx.rt.bar.volume)
  const len = Math.max(1, ctx.int(2, undefined, 20) ?? 20)
  if (!ctx.state.data) ctx.state.data = { pv: [] as number[], v: [] as number[] }
  const d = ctx.state.data as { pv: number[]; v: number[] }
  if (src === null || vol === null) return null
  pushWindow(d.pv, src * vol, len)
  pushWindow(d.v, vol, len)
  if (!windowHas(d.pv, len) || !windowHas(d.v, len)) return null
  let spv = 0
  let sv = 0
  for (let k = 0; k < len; k++) {
    spv += d.pv[k]
    sv += d.v[k]
  }
  return sv === 0 ? null : spv / sv
}

function taRsi(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
  if (!ctx.state.data)
    ctx.state.data = {
      prev: null as number | null,
      avgGain: null as number | null,
      avgLoss: null as number | null,
      prevSrc: null as number | null,
      count: 0,
      gains: [] as number[],
      losses: [] as number[],
    }
  const d = ctx.state.data as {
    prev: number | null
    avgGain: number | null
    avgLoss: number | null
    prevSrc: number | null
    count: number
    gains: number[]
    losses: number[]
  }
  if (src === null) return d.prev
  if (d.prevSrc !== null) {
    const change = src - d.prevSrc
    const gain = Math.max(0, change)
    const loss = Math.max(0, -change)
    if (d.avgGain === null) {
      d.gains.push(gain)
      d.losses.push(loss)
      d.count++
      if (d.count >= len) {
        d.avgGain = d.gains.reduce((a, b) => a + b, 0) / len
        d.avgLoss = d.losses.reduce((a, b) => a + b, 0) / len
      }
    } else {
      const alpha = 1 / len
      if (d.avgGain !== null && d.avgLoss !== null) {
        d.avgGain = alpha * gain + (1 - alpha) * d.avgGain
        d.avgLoss = alpha * loss + (1 - alpha) * d.avgLoss
      }
    }
    if (d.avgGain !== null && d.avgLoss !== null) {
      const ag = d.avgGain
      const al = d.avgLoss
      if (al === 0) {
        d.prev = ag === 0 ? 50 : 100
      } else {
        const rs = ag / al
        d.prev = 100 - 100 / (1 + rs)
      }
    }
  }
  d.prevSrc = src
  return d.prev
}

function taMacd(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const fast = Math.max(1, ctx.int(1, undefined, 12) ?? 12)
  const slow = Math.max(1, ctx.int(2, undefined, 26) ?? 26)
  const sig = Math.max(1, ctx.int(3, undefined, 9) ?? 9)
  if (!ctx.state.data)
    ctx.state.data = {
      fast: null as number | null,
      slow: null as number | null,
      signal: null as number | null,
      sigCount: 0,
    }
  const d = ctx.state.data as {
    fast: number | null
    slow: number | null
    signal: number | null
    sigCount: number
  }
  if (src === null) return null
  const aF = 2 / (fast + 1)
  const aS = 2 / (slow + 1)
  const aSig = 2 / (sig + 1)
  d.fast = d.fast === null ? src : aF * src + (1 - aF) * d.fast
  d.slow = d.slow === null ? src : aS * src + (1 - aS) * d.slow
  const macdLine = d.fast - d.slow
  d.signal = d.signal === null ? macdLine : aSig * macdLine + (1 - aSig) * d.signal
  d.sigCount++
  const hist = macdLine - d.signal
  return [macdLine, d.signal, hist]
}

function taStoch(ctx: BuiltinCtx): PineValue {
  const close = ctx.num(0)
  const high = ctx.num(1)
  const low = ctx.num(2)
  const len = Math.max(1, ctx.int(3, undefined, 14) ?? 14)
  if (!ctx.state.data)
    ctx.state.data = { highs: [] as number[], lows: [] as number[] }
  const d = ctx.state.data as { highs: number[]; lows: number[] }
  if (close === null || high === null || low === null) return null
  pushWindow(d.highs, high, len)
  pushWindow(d.lows, low, len)
  if (!windowHas(d.highs, len) || !windowHas(d.lows, len)) return null
  const hh = Math.max(...d.highs)
  const ll = Math.min(...d.lows)
  if (hh === ll) return 50
  return ((close - ll) / (hh - ll)) * 100
}

function trueRange(rt: BuiltinCtx['rt']): number {
  const b = rt.bar
  if (rt.i === 0) return b.high - b.low
  const pc = rt.bars[rt.i - 1].close
  return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
}

function taAtr(ctx: BuiltinCtx): PineValue {
  const len = Math.max(1, ctx.int(0, undefined, 14) ?? 14)
  if (!ctx.state.data) ctx.state.data = { prev: null as number | null }
  const d = ctx.state.data as { prev: number | null }
  const tr = trueRange(ctx.rt)
  const alpha = 1 / len
  if (d.prev === null) d.prev = tr
  else d.prev = alpha * tr + (1 - alpha) * d.prev
  return d.prev
}

function taTr(ctx: BuiltinCtx): PineValue {
  const handleNa = ctx.bool(0, undefined, false)
  const tr = trueRange(ctx.rt)
  if (!handleNa && ctx.rt.i === 0) return null
  return tr
}

function taStdev(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 20) ?? 20)
  if (!ctx.state.data) ctx.state.data = { win: [] as number[] }
  const d = ctx.state.data as { win: number[] }
  if (src === null) return null
  pushWindow(d.win, src, len)
  if (!windowHas(d.win, len)) return null
  const mean = windowMean(d.win)!
  let sq = 0
  for (const x of d.win) sq += (x - mean) * (x - mean)
  return Math.sqrt(sq / len)
}

function taBb(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 20) ?? 20)
  const mult = ctx.num(2, undefined, 2) ?? 2
  if (!ctx.state.data) ctx.state.data = { win: [] as number[] }
  const d = ctx.state.data as { win: number[] }
  if (src === null) return null
  pushWindow(d.win, src, len)
  if (!windowHas(d.win, len)) return null
  const mean = windowMean(d.win)!
  let sq = 0
  for (const x of d.win) sq += (x - mean) * (x - mean)
  const sd = Math.sqrt(sq / len)
  return [mean, mean + mult * sd, mean - mult * sd]
}

function taSupertrend(ctx: BuiltinCtx): PineValue {
  const factor = ctx.num(0, undefined, 3) ?? 3
  const len = Math.max(1, ctx.int(1, undefined, 10) ?? 10)
  const rt = ctx.rt
  if (!ctx.state.data)
    ctx.state.data = {
      atrPrev: null as number | null,
      prevLower: null as number | null,
      prevUpper: null as number | null,
      prevST: null as number | null,
      prevDir: null as number | null,
    }
  const d = ctx.state.data as {
    atrPrev: number | null
    prevLower: number | null
    prevUpper: number | null
    prevST: number | null
    prevDir: number | null
  }
  const b = rt.bar
  const alpha = 1 / len
  const tr = trueRange(rt)
  d.atrPrev = d.atrPrev === null ? tr : alpha * tr + (1 - alpha) * d.atrPrev
  const atr = d.atrPrev
  const src = (b.high + b.low) / 2
  let upperBand = src + factor * atr
  let lowerBand = src - factor * atr
  const prevClose = rt.i > 0 ? rt.bars[rt.i - 1].close : b.close
  if (d.prevLower !== null) {
    lowerBand = lowerBand > d.prevLower || prevClose < d.prevLower ? lowerBand : d.prevLower
  }
  if (d.prevUpper !== null) {
    upperBand = upperBand < d.prevUpper || prevClose > d.prevUpper ? upperBand : d.prevUpper
  }
  let dir: number
  if (d.prevST === null || d.prevDir === null) {
    dir = -1
  } else if (d.prevST === d.prevUpper) {
    dir = b.close > upperBand ? -1 : 1
  } else {
    dir = b.close < lowerBand ? 1 : -1
  }
  const st = dir === -1 ? lowerBand : upperBand
  d.prevLower = lowerBand
  d.prevUpper = upperBand
  d.prevST = st
  d.prevDir = dir
  return [st, dir]
}

function crossState(ctx: BuiltinCtx): { prevA: number | null; prevB: number | null } {
  if (!ctx.state.data) ctx.state.data = { prevA: null, prevB: null }
  return ctx.state.data as { prevA: number | null; prevB: number | null }
}

function taCrossover(ctx: BuiltinCtx): PineValue {
  const a = ctx.num(0)
  const b = ctx.num(1)
  const d = crossState(ctx)
  const res =
    a !== null && b !== null && d.prevA !== null && d.prevB !== null && a > b && d.prevA <= d.prevB
  d.prevA = a
  d.prevB = b
  return res
}

function taCrossunder(ctx: BuiltinCtx): PineValue {
  const a = ctx.num(0)
  const b = ctx.num(1)
  const d = crossState(ctx)
  const res =
    a !== null && b !== null && d.prevA !== null && d.prevB !== null && a < b && d.prevA >= d.prevB
  d.prevA = a
  d.prevB = b
  return res
}

function taCross(ctx: BuiltinCtx): PineValue {
  const a = ctx.num(0)
  const b = ctx.num(1)
  const d = crossState(ctx)
  const res =
    a !== null &&
    b !== null &&
    d.prevA !== null &&
    d.prevB !== null &&
    ((a > b && d.prevA <= d.prevB) || (a < b && d.prevA >= d.prevB))
  d.prevA = a
  d.prevB = b
  return res
}

function windowFn(kind: 'max' | 'min'): BuiltinFn {
  return (ctx: BuiltinCtx) => {
    const src = ctx.num(0)
    const len = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
    if (!ctx.state.data) ctx.state.data = { win: [] as number[] }
    const d = ctx.state.data as { win: number[] }
    if (src === null) return null
    pushWindow(d.win, src, len)
    if (!windowHas(d.win, len)) return null
    return kind === 'max' ? Math.max(...d.win) : Math.min(...d.win)
  }
}

function taChange(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 1) ?? 1)
  if (!ctx.state.data) ctx.state.data = { buf: [] as number[] }
  const d = ctx.state.data as { buf: number[] }
  pushWindow(d.buf, src, len + 1)
  if (d.buf.length < len + 1 || d.buf.some((x) => isNaN(x))) return null
  return d.buf[d.buf.length - 1] - d.buf[d.buf.length - 1 - len]
}

function taCum(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  if (!ctx.state.data) ctx.state.data = { sum: 0 }
  const d = ctx.state.data as { sum: number }
  if (src !== null) d.sum += src
  return d.sum
}

function taVwap(ctx: BuiltinCtx): PineValue {
  const b = ctx.rt.bar
  if (!ctx.state.data) ctx.state.data = { pv: 0, v: 0 }
  const d = ctx.state.data as { pv: number; v: number }
  const tp = (b.high + b.low + b.close) / 3
  const vol = b.volume || 1
  d.pv += tp * vol
  d.v += vol
  return d.v > 0 ? d.pv / d.v : null
}

function taBarssince(ctx: BuiltinCtx): PineValue {
  const cond = ctx.bool(0)
  if (!ctx.state.data) ctx.state.data = { count: null as number | null }
  const d = ctx.state.data as { count: number | null }
  if (cond) d.count = 0
  else if (d.count !== null) d.count++
  return d.count
}

function taValuewhen(ctx: BuiltinCtx): PineValue {
  const cond = ctx.bool(0)
  const src = ctx.raw(1)
  const occ = ctx.int(2, undefined, 0) ?? 0
  if (!ctx.state.data) ctx.state.data = { values: [] as PineValue[] }
  const d = ctx.state.data as { values: PineValue[] }
  if (cond) d.values.push(src)
  if (d.values.length > occ + 1) return d.values[d.values.length - 1 - occ]
  return null
}

function trendFn(dir: 1 | -1): BuiltinFn {
  return (ctx: BuiltinCtx) => {
    const src = ctx.num(0)
    const len = Math.max(1, ctx.int(1, undefined, 5) ?? 5)
    if (!ctx.state.data) ctx.state.data = { buf: [] as number[] }
    const d = ctx.state.data as { buf: number[] }
    if (src === null) return false
    pushWindow(d.buf, src, len + 1)
    if (d.buf.length < len + 1 || d.buf.some((x) => isNaN(x))) return false
    for (let k = d.buf.length - 1; k > d.buf.length - 1 - len; k--) {
      if (dir === 1 ? d.buf[k] <= d.buf[k - 1] : d.buf[k] >= d.buf[k - 1]) return false
    }
    return true
  }
}

function taLinreg(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 20) ?? 20)
  const offset = ctx.int(2, undefined, 0) ?? 0
  if (!ctx.state.data) ctx.state.data = { win: [] as number[] }
  const d = ctx.state.data as { win: number[] }
  if (src === null) return null
  pushWindow(d.win, src, len)
  if (!windowHas(d.win, len)) return null
  const n = len
  let sumX = 0
  let sumY = 0
  let sumXY = 0
  let sumXX = 0
  for (let k = 0; k < n; k++) {
    const x = k
    const y = d.win[k]
    sumX += x
    sumY += y
    sumXY += x * y
    sumXX += x * x
  }
  const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX)
  const intercept = (sumY - slope * sumX) / n
  return intercept + slope * (n - 1 + offset)
}

function taObv(ctx: BuiltinCtx): PineValue {
  if (!ctx.state.data) ctx.state.data = { sum: 0, prevClose: null as number | null }
  const d = ctx.state.data as { sum: number; prevClose: number | null }
  const b = ctx.rt.bar
  if (d.prevClose !== null && b.volume) {
    if (b.close > d.prevClose) d.sum += b.volume
    else if (b.close < d.prevClose) d.sum -= b.volume
  }
  d.prevClose = b.close
  return d.sum
}

function taFixnan(ctx: BuiltinCtx): PineValue {
  const src = ctx.raw(0)
  if (!ctx.state.data) ctx.state.data = { last: null as PineValue }
  const d = ctx.state.data as { last: PineValue }
  if (src !== null) d.last = src
  return d.last
}

function taCci(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 20) ?? 20)
  if (!ctx.state.data) ctx.state.data = { win: [] as number[] }
  const d = ctx.state.data as { win: number[] }
  if (src === null) return null
  pushWindow(d.win, src, len)
  if (!windowHas(d.win, len)) return null
  const mean = windowMean(d.win)!
  let md = 0
  for (const x of d.win) md += Math.abs(x - mean)
  md /= len
  if (md === 0) return 0
  return (src - mean) / (0.015 * md)
}

function taMfi(ctx: BuiltinCtx): PineValue {
  const tp = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
  if (!ctx.state.data)
    ctx.state.data = {
      pos: [] as number[],
      neg: [] as number[],
      prevTp: null as number | null,
    }
  const d = ctx.state.data as { pos: number[]; neg: number[]; prevTp: number | null }
  if (tp === null) return d.prevTp === null ? null : 50
  const vol = ctx.rt.bar.volume || 0
  if (d.prevTp !== null) {
    const flow = tp * vol
    pushWindow(d.pos, tp > d.prevTp ? flow : 0, len)
    pushWindow(d.neg, tp < d.prevTp ? flow : 0, len)
  } else {
    pushWindow(d.pos, 0, len)
    pushWindow(d.neg, 0, len)
  }
  d.prevTp = tp
  if (!windowHas(d.pos, len) || !windowHas(d.neg, len)) return null
  const sp = d.pos.reduce((a, b) => a + b, 0)
  const sn = d.neg.reduce((a, b) => a + b, 0)
  if (sp + sn === 0) return 50
  return 100 - 100 / (1 + sp / sn)
}

function taWpr(ctx: BuiltinCtx): PineValue {
  const len = Math.max(1, ctx.int(0, undefined, 14) ?? 14)
  const b = ctx.rt.bar
  if (!ctx.state.data) ctx.state.data = { highs: [] as number[], lows: [] as number[] }
  const d = ctx.state.data as { highs: number[]; lows: number[] }
  pushWindow(d.highs, b.high, len)
  pushWindow(d.lows, b.low, len)
  if (!windowHas(d.highs, len) || !windowHas(d.lows, len)) return null
  const hh = Math.max(...d.highs)
  const ll = Math.min(...d.lows)
  if (hh === ll) return -50
  return ((hh - b.close) / (hh - ll)) * -100
}

function taRoc(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 10) ?? 10)
  if (!ctx.state.data) ctx.state.data = { buf: [] as number[] }
  const d = ctx.state.data as { buf: number[] }
  if (src === null) return null
  pushWindow(d.buf, src, len + 1)
  if (d.buf.length < len + 1 || d.buf.some((x) => isNaN(x))) return null
  const old = d.buf[0]
  if (old === 0) return null
  return ((src - old) / old) * 100
}

function taSar(ctx: BuiltinCtx): PineValue {
  const start = ctx.num(0, undefined, 0.02) ?? 0.02
  const inc = ctx.num(1, undefined, 0.02) ?? 0.02
  const maxAf = ctx.num(2, undefined, 0.2) ?? 0.2
  if (!ctx.state.data)
    ctx.state.data = {
      trend: 1,
      ep: null as number | null,
      af: start,
      sar: null as number | null,
    }
  const d = ctx.state.data as {
    trend: number
    ep: number | null
    af: number
    sar: number | null
  }
  const rt = ctx.rt
  const b = rt.bar
  const prev = rt.i > 0 ? rt.bars[rt.i - 1] : null
  if (d.sar === null || d.ep === null) {
    d.sar = b.low
    d.ep = b.high
    d.trend = 1
    d.af = start
    return d.sar
  }
  let sar = d.sar + d.af * (d.ep - d.sar)
  if (d.trend === 1) {
    if (prev) sar = Math.min(sar, prev.low)
    if (b.high > d.ep) {
      d.ep = b.high
      d.af = Math.min(d.af + inc, maxAf)
    }
    if (sar > b.low) {
      d.trend = -1
      sar = d.ep
      d.ep = b.low
      d.af = start
    }
  } else {
    if (prev) sar = Math.max(sar, prev.high)
    if (b.low < d.ep) {
      d.ep = b.low
      d.af = Math.min(d.af + inc, maxAf)
    }
    if (sar < b.high) {
      d.trend = 1
      sar = d.ep
      d.ep = b.high
      d.af = start
    }
  }
  d.sar = sar
  return sar
}

function taKc(ctx: BuiltinCtx): PineValue {
  const src = ctx.num(0)
  const len = Math.max(1, ctx.int(1, undefined, 20) ?? 20)
  const mult = ctx.num(2, undefined, 2) ?? 2
  if (!ctx.state.data)
    ctx.state.data = { maPrev: null as number | null, rangeSum: [] as number[] }
  const d = ctx.state.data as { maPrev: number | null; rangeSum: number[] }
  if (src === null) return null
  const alpha = 1 / len
  d.maPrev = d.maPrev === null ? src : alpha * src + (1 - alpha) * d.maPrev
  pushWindow(d.rangeSum, trueRange(ctx.rt), len)
  if (!windowHas(d.rangeSum, len) || d.maPrev === null) return null
  const rangeMean = d.rangeSum.reduce((a, b) => a + b, 0) / len
  const mid = d.maPrev
  return [mid + mult * rangeMean, mid, mid - mult * rangeMean]
}

function taDmi(ctx: BuiltinCtx): PineValue {
  const diLen = Math.max(1, ctx.int(0, undefined, 14) ?? 14)
  const adxLen = Math.max(1, ctx.int(1, undefined, 14) ?? 14)
  if (!ctx.state.data)
    ctx.state.data = {
      trS: null as number | null,
      pS: null as number | null,
      mS: null as number | null,
      adx: null as number | null,
      dxCount: 0,
      dxSum: 0,
      adxReady: false,
      prevHigh: null as number | null,
      prevLow: null as number | null,
    }
  const d = ctx.state.data as {
    trS: number | null
    pS: number | null
    mS: number | null
    adx: number | null
    dxCount: number
    dxSum: number
    adxReady: boolean
    prevHigh: number | null
    prevLow: number | null
  }
  const b = ctx.rt.bar
  const tr = trueRange(ctx.rt)
  let plusDM = 0
  let minusDM = 0
  if (d.prevHigh !== null && d.prevLow !== null) {
    const up = b.high - d.prevHigh
    const down = d.prevLow - b.low
    if (up > down && up > 0) plusDM = up
    if (down > up && down > 0) minusDM = down
  }
  d.prevHigh = b.high
  d.prevLow = b.low
  const a = 1 / diLen
  d.trS = d.trS === null ? tr : a * tr + (1 - a) * d.trS
  d.pS = d.pS === null ? plusDM : a * plusDM + (1 - a) * d.pS
  d.mS = d.mS === null ? minusDM : a * minusDM + (1 - a) * d.mS
  if (d.trS === null || d.trS === 0 || d.pS === null || d.mS === null) return null
  const dip = (100 * d.pS) / d.trS
  const dim = (100 * d.mS) / d.trS
  const sum = dip + dim
  const dx = sum === 0 ? 0 : (100 * Math.abs(dip - dim)) / sum
  // Wilder-smooth ADX over adxLen once DI values exist
  d.dxCount++
  if (!d.adxReady) {
    d.dxSum += dx
    if (d.dxCount >= adxLen) {
      d.adx = d.dxSum / adxLen
      d.adxReady = true
    }
  } else {
    d.adx = ((d.adx ?? 0) * (adxLen - 1) + dx) / adxLen
  }
  return [dip, dim, d.adx]
}

function pivotFn(kind: 'high' | 'low'): BuiltinFn {
  return (ctx: BuiltinCtx) => {
    const src = ctx.num(0)
    const left = Math.max(1, ctx.int(1, undefined, 5) ?? 5)
    const right = Math.max(1, ctx.int(2, undefined, 5) ?? 5)
    if (!ctx.state.data) ctx.state.data = { buf: [] as number[] }
    const d = ctx.state.data as { buf: number[] }
    if (src === null) return null
    const need = left + right + 1
    d.buf.push(src)
    if (d.buf.length > need) d.buf.shift()
    if (d.buf.length < need) return null
    const center = d.buf[need - 1 - right]
    let isPivot = true
    for (let k = 0; k < need; k++) {
      if (k === need - 1 - right) continue
      if (kind === 'high' ? d.buf[k] >= center : d.buf[k] <= center) {
        isPivot = false
        break
      }
    }
    return isPivot ? center : null
  }
}

// ---------- math.* ----------

const M = Math

function mathN(ctx: BuiltinCtx, pos: number, def?: number | null): number | null {
  const v = ctx.num(pos, undefined, def)
  return v
}

const NS_MATH: Record<string, BuiltinFn> = {
  abs: (c) => {
    const v = mathN(c, 0)
    return v === null ? null : M.abs(v)
  },
  max: (c) => {
    let best: number | null = null
    for (let k = 0; k < Math.max(c.args.length, 1); k++) {
      const v = mathN(c, k)
      if (v !== null && (best === null || v > best)) best = v
    }
    return best
  },
  min: (c) => {
    let best: number | null = null
    for (let k = 0; k < Math.max(c.args.length, 1); k++) {
      const v = mathN(c, k)
      if (v !== null && (best === null || v < best)) best = v
    }
    return best
  },
  pow: (c) => {
    const a = mathN(c, 0)
    const b = mathN(c, 1)
    return a === null || b === null ? null : M.pow(a, b)
  },
  sqrt: (c) => {
    const v = mathN(c, 0)
    return v === null || v < 0 ? null : M.sqrt(v)
  },
  round: (c) => {
    const v = mathN(c, 0)
    if (v === null) return null
    const p = mathN(c, 1, 0)
    const f = M.pow(10, p ?? 0)
    return M.round(v * f) / f
  },
  floor: (c) => {
    const v = mathN(c, 0)
    return v === null ? null : M.floor(v)
  },
  ceil: (c) => {
    const v = mathN(c, 0)
    return v === null ? null : M.ceil(v)
  },
  log: (c) => {
    const v = mathN(c, 0)
    return v === null || v <= 0 ? null : M.log(v)
  },
  log10: (c) => {
    const v = mathN(c, 0)
    return v === null || v <= 0 ? null : M.log10(v)
  },
  exp: (c) => {
    const v = mathN(c, 0)
    return v === null ? null : M.exp(v)
  },
  sign: (c) => {
    const v = mathN(c, 0)
    return v === null ? null : M.sign(v)
  },
  avg: (c) => {
    let s = 0
    let n = 0
    for (let k = 0; k < c.args.length; k++) {
      const v = mathN(c, k)
      if (v !== null) {
        s += v
        n++
      }
    }
    return n === 0 ? null : s / n
  },
  sum: (c) => {
    let s = 0
    for (let k = 0; k < c.args.length; k++) {
      const v = mathN(c, k)
      if (v !== null) s += v
    }
    return s
  },
  todegrees: (c) => {
    const v = mathN(c, 0)
    return v === null ? null : (v * 180) / M.PI
  },
  toradians: (c) => {
    const v = mathN(c, 0)
    return v === null ? null : (v * M.PI) / 180
  },
  random: () => M.random(),
}

// ---------- str.* ----------

function fmtNum(v: number, format?: string | null): string {
  if (format && format.includes('#.##')) {
    const decimals = (format.split('.')[1] || '').replace(/#+$/, '').length
    return v.toFixed(decimals)
  }
  return String(v)
}

const NS_STR: Record<string, BuiltinFn> = {
  tostring: (c) => {
    const v = c.raw(0)
    const format = c.raw(1) as string | null
    if (na(v)) return 'NaN'
    if (typeof v === 'number') return fmtNum(v, format)
    if (typeof v === 'boolean') return v ? 'true' : 'false'
    if (isColor(v)) {
      return `#${[v.r, v.g, v.b].map((x) => x.toString(16).padStart(2, '0')).join('')}`
    }
    return String(v)
  },
  tonumber: (c) => {
    const v = c.str(0)
    if (v === null) return null
    const n = parseFloat(v)
    return isNaN(n) ? null : n
  },
  length: (c) => {
    const v = c.str(0)
    return v === null ? null : v.length
  },
  contains: (c) => {
    const s = c.str(0)
    const sub = c.str(1)
    return s !== null && sub !== null ? s.includes(sub) : false
  },
  upper: (c) => c.str(0)?.toUpperCase() ?? null,
  lower: (c) => c.str(0)?.toLowerCase() ?? null,
  concat: (c) => {
    let out = ''
    for (let k = 0; k < c.args.length; k++) {
      const v = c.raw(k)
      if (!na(v)) out += typeof v === 'number' ? fmtNum(v) : String(v)
    }
    return out
  },
}

// ---------- color.* ----------

function colorArgs(c: BuiltinCtx): { r: number; g: number; b: number; a: number } {
  const v = c.raw(0)
  const col = toColor(v)
  // Pine transparency: 0 = fully opaque, 100 = fully transparent
  const t = c.num(1, undefined, (1 - col.a) * 100) ?? 0
  return { r: col.r, g: col.g, b: col.b, a: Math.max(0, Math.min(100, 100 - t)) / 100 }
}

const NS_COLOR: Record<string, BuiltinFn> = {
  new: (c) => {
    const { r, g, b, a } = colorArgs(c)
    return { r, g, b, a }
  },
  rgb: (c) => {
    const r = c.num(0, undefined, 0) ?? 0
    const g = c.num(1, undefined, 0) ?? 0
    const b = c.num(2, undefined, 0) ?? 0
    const t = c.num(3, undefined, 0) ?? 0
    return {
      r: M.max(0, M.min(255, r)),
      g: M.max(0, M.min(255, g)),
      b: M.max(0, M.min(255, b)),
      a: (100 - M.max(0, M.min(100, t))) / 100,
    }
  },
  from_gradient: (c) => {
    const value = c.num(0)
    const bottom = c.num(1, undefined, 0) ?? 0
    const top = c.num(2, undefined, 1) ?? 1
    const cBot = toColor(c.raw(3))
    const cTop = toColor(c.raw(4))
    if (value === null) return cBot
    const t = M.max(0, M.min(1, (value - bottom) / (top - bottom || 1)))
    return {
      r: cBot.r + (cTop.r - cBot.r) * t,
      g: cBot.g + (cTop.g - cBot.g) * t,
      b: cBot.b + (cTop.b - cBot.b) * t,
      a: cBot.a + (cTop.a - cBot.a) * t,
    }
  },
  r: (c) => toColor(c.raw(0)).r,
  g: (c) => toColor(c.raw(0)).g,
  b: (c) => toColor(c.raw(0)).b,
  t: (c) => toColor(c.raw(0)).a * 100,
}

// ---------- input.* ----------

function registerInput(
  ctx: BuiltinCtx,
  kind: InputKind,
  defval: PineValue,
  title: string,
  opts: {
    minval?: number | null
    maxval?: number | null
    step?: number | null
    options?: string[] | null
    group?: string | null
    inline?: string | null
    tooltip?: string | null
  }
): PineValue {
  const desc: InputDesc = {
    id: ctx.node.id,
    kind,
    title,
    defval:
      kind === 'bool'
        ? Boolean(defval)
        : kind === 'int' || kind === 'float'
          ? Number(defval) || 0
          : String(defval ?? ''),
    minval: opts.minval ?? undefined,
    maxval: opts.maxval ?? undefined,
    step: opts.step ?? undefined,
    options: opts.options ?? undefined,
    group: opts.group ?? undefined,
    inline: opts.inline ?? undefined,
    tooltip: opts.tooltip ?? undefined,
  }
  ctx.rt.meta.kind = ctx.rt.meta.kind || 'indicator'
  // dedupe by node id
  const existing = ctx.rt.inputs.find((x) => x.id === desc.id)
  if (existing) Object.assign(existing, desc)
  else ctx.rt.inputs.push(desc)
  const override = ctx.rt.paramOverrides[desc.id]
  if (override !== undefined) {
    return kind === 'int' || kind === 'float'
      ? Number(override)
      : kind === 'bool'
        ? Boolean(override)
        : override
  }
  return defval
}

function inputArg(ctx: BuiltinCtx, pos: number, name: string, def?: PineValue): PineValue {
  const a = ctx.named(name)
  if (a) return a.value
  return ctx.has(pos) ? ctx.raw(pos) : (def ?? null)
}

const NS_INPUT: Record<string, BuiltinFn> = {
  int: (c) => {
    const defv = inputArg(c, 0, 'defval', 0)
    return registerInput(c, 'int', typeof defv === 'number' ? defv : 0, String(inputArg(c, 1, 'title', 'Input')), {
      minval: inputArg(c, 2, 'minval') as number | null,
      maxval: inputArg(c, 3, 'maxval') as number | null,
      step: inputArg(c, 4, 'step') as number | null,
      group: inputArg(c, 5, 'group') as string | null,
      tooltip: inputArg(c, 6, 'tooltip') as string | null,
      inline: inputArg(c, 7, 'inline') as string | null,
    })
  },
  float: (c) => {
    const defv = inputArg(c, 0, 'defval', 0)
    return registerInput(c, 'float', typeof defv === 'number' ? defv : 0, String(inputArg(c, 1, 'title', 'Input')), {
      minval: inputArg(c, 2, 'minval') as number | null,
      maxval: inputArg(c, 3, 'maxval') as number | null,
      step: inputArg(c, 4, 'step') as number | null,
      group: inputArg(c, 5, 'group') as string | null,
      tooltip: inputArg(c, 6, 'tooltip') as string | null,
      inline: inputArg(c, 7, 'inline') as string | null,
    })
  },
  bool: (c) => {
    const defv = inputArg(c, 0, 'defval', false)
    return registerInput(c, 'bool', Boolean(defv), String(inputArg(c, 1, 'title', 'Input')), {
      group: inputArg(c, 2, 'group') as string | null,
      tooltip: inputArg(c, 3, 'tooltip') as string | null,
      inline: inputArg(c, 4, 'inline') as string | null,
    })
  },
  string: (c) => {
    const defv = inputArg(c, 0, 'defval', '')
    const options = inputArg(c, 2, 'options') as PineValue[] | null
    return registerInput(c, 'string', String(defv ?? ''), String(inputArg(c, 1, 'title', 'Input')), {
      options: Array.isArray(options) ? options.map(String) : null,
      group: inputArg(c, 3, 'group') as string | null,
      tooltip: inputArg(c, 4, 'tooltip') as string | null,
      inline: inputArg(c, 5, 'inline') as string | null,
    })
  },
  color: (c) => {
    const defv = inputArg(c, 0, 'defval', '#2962FF')
    return registerInput(c, 'color', typeof defv === 'string' ? defv : '#2962FF', String(inputArg(c, 1, 'title', 'Input')), {
      group: inputArg(c, 2, 'group') as string | null,
      tooltip: inputArg(c, 3, 'tooltip') as string | null,
      inline: inputArg(c, 4, 'inline') as string | null,
    })
  },
  source: (c) => {
    const defv = inputArg(c, 0, 'defval', null)
    let name = 'close'
    if (defv !== null && typeof defv === 'object' && '__source' in defv) {
      name = (defv as { __source: string }).__source
    }
    const registered = registerInput(c, 'source', name, String(inputArg(c, 1, 'title', 'Source')), {
      group: inputArg(c, 2, 'group') as string | null,
      tooltip: inputArg(c, 3, 'tooltip') as string | null,
    })
    return { __source: String(registered) }
  },
  text_area: (c) => registerInput(c, 'string', String(inputArg(c, 0, 'defval', '')), String(inputArg(c, 1, 'title', 'Input')), {}),
  time: (c) => registerInput(c, 'int', Number(inputArg(c, 0, 'defval', 0)), String(inputArg(c, 1, 'title', 'Input')), {}),
}

// ---------- top-level output functions ----------

function plotColor(ctx: BuiltinCtx, defColor: string): PineColor {
  const a = ctx.named('color')
  if (a) {
    if (na(a.value)) return hexToColor(defColor)
    if (isColor(a.value)) return a.value
    if (typeof a.value === 'string') return hexToColor(a.value)
    return hexToColor(defColor)
  }
  return hexToColor(defColor)
}

function ensurePlot(ctx: BuiltinCtx, overlay: boolean | undefined): PlotHandle {
  const existing = ctx.rt.plots.find((p) => p.id === ctx.node.id)
  if (!existing) {
    ctx.rt.plots.push({
      id: ctx.node.id,
      title: `Plot ${ctx.rt.plots.length + 1}`,
      data: [],
      color: '',
      style: 'line',
      lineWidth: 1,
      histbase: 0,
      overlay: overlay ?? ctx.rt.meta.overlay,
      display: true,
    })
  }
  return { __plot: ctx.node.id }
}

function lastSeg(v: unknown): string {
  return String(v ?? '').split('.').pop() ?? ''
}

const NS_PLOT_STYLE_FN: BuiltinFn = (ctx) => {
  const handle = ensurePlot(ctx, undefined)
  const plot = ctx.rt.plots.find((p) => p.id === (handle as PlotHandle).__plot)!
  const series = ctx.num(0)
  const styleArg = ctx.raw(2, 'style')
  const colorArg = ctx.named('color')?.value ?? null
  const linewidth = ctx.num(3, 'linewidth', 1) ?? 1
  const histbase = ctx.num(4, 'histbase', 0) ?? 0
  const displayArg = ctx.named('display')?.value
  const titleArg = ctx.named('title')?.value

  if (typeof titleArg === 'string' && titleArg) plot.title = titleArg
  else if (ctx.has(1) && typeof ctx.raw(1) === 'string' && ctx.raw(1)) plot.title = String(ctx.raw(1))
  const styleSeg = lastSeg(styleArg)
  if (styleSeg.startsWith('style_')) {
    const s = styleSeg.replace('style_', '') as typeof plot.style
    plot.style = s === 'linebr' ? 'line' : s
  }
  plot.lineWidth = linewidth
  plot.histbase = histbase
  const displaySeg = lastSeg(displayArg)
  if (displayArg !== null && displayArg !== undefined && displaySeg === 'none') plot.display = false
  // per-bar color (supports series colors)
  if (!plot.colorData) plot.colorData = []
  plot.colorData[ctx.rt.i] = colorArg !== null && (isColor(colorArg) || typeof colorArg === 'string')
    ? colorToCss(toColor(colorArg))
    : null
  plot.data[ctx.rt.i] = series
  return handle
}

const TOP_PLOT: BuiltinFn = (ctx) => {
  return NS_PLOT_STYLE_FN(ctx)
}

function shapePosition(ctx: BuiltinCtx): 'aboveBar' | 'belowBar' | 'inBar' {
  const loc = lastSeg(ctx.raw(3, 'location'))
  if (loc === 'abovebar' || loc === 'top') return 'aboveBar'
  if (loc === 'belowbar' || loc === 'bottom') return 'belowBar'
  return 'aboveBar'
}

const TOP_PLOTSHAPE: BuiltinFn = (ctx) => {
  const cond = ctx.bool(0)
  const existing = ctx.rt.shapes.find((s) => s.id === ctx.node.id)
  if (!existing) {
    ctx.rt.shapes.push({
      id: ctx.node.id,
      title: String(ctx.raw(1, 'title') ?? ''),
      markers: [],
      overlay: true,
    })
  }
  const shape = ctx.rt.shapes.find((s) => s.id === ctx.node.id)!
  const style = lastSeg(ctx.raw(2, 'style') ?? 'shape.circle').replace('shape_', '')
  const color = ctx.named('color')
    ? colorToCss(toColor(ctx.named('color')!.value))
    : colorToCss(hexToColor('#2962FF'))
  const size = lastSeg(ctx.raw(5, 'size') ?? 'size.small').replace('size_', '')
  const text = String(ctx.raw(6, 'text') ?? '') || String(ctx.named('text')?.value ?? '')
  if (cond) {
    shape.markers.push({
      index: ctx.rt.i,
      position: shapePosition(ctx),
      shape: style,
      color,
      text,
      size,
    })
  }
  return null
}

const TOP_HLINE: BuiltinFn = (ctx) => {
  const price = ctx.num(0)
  const title = String(ctx.raw(1, 'title') ?? '')
  const color = ctx.named('color')
    ? colorToCss(toColor(ctx.named('color')!.value))
    : colorToCss(hexToColor('#787B86'))
  const style = lastSeg(ctx.raw(2, 'linestyle') ?? 'hline.style_solid').replace('style_', '') as
    | 'solid'
    | 'dashed'
    | 'dotted'
  if (price !== null) {
    // register once per call site
    if (!ctx.rt.hlines.some((h) => h.id === ctx.node.id)) {
      ctx.rt.hlines.push({
        id: ctx.node.id,
        price,
        title,
        color,
        style: ['dashed', 'dotted'].includes(style) ? style : 'solid',
        overlay: ctx.rt.meta.overlay,
      })
    }
  }
  return null
}

const TOP_BGCOLOR: BuiltinFn = (ctx) => {
  const c = ctx.raw(0)
  if (isColor(c) || typeof c === 'string') {
    ctx.rt.bgcolors[ctx.rt.i] = colorToCss(toColor(c))
  } else {
    ctx.rt.bgcolors[ctx.rt.i] = null
  }
  return null
}

const TOP_BARCOLOR: BuiltinFn = (ctx) => {
  const c = ctx.raw(0)
  if (isColor(c) || typeof c === 'string') {
    ctx.rt.barcolors[ctx.rt.i] = colorToCss(toColor(c))
  } else {
    ctx.rt.barcolors[ctx.rt.i] = null
  }
  return null
}

const TOP_FILL: BuiltinFn = (ctx) => {
  const a = ctx.raw(0)
  const b = ctx.raw(1)
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    '__plot' in a &&
    typeof b === 'object' &&
    '__plot' in b
  ) {
    if (!ctx.rt.fills.some((f) => f.id === ctx.node.id)) {
      const color = ctx.named('color')
        ? colorToCss(toColor(ctx.named('color')!.value))
        : 'rgba(41,98,255,0.12)'
      ctx.rt.fills.push({
        id: ctx.node.id,
        title: String(ctx.named('title')?.value ?? ''),
        a: (a as PlotHandle).__plot,
        b: (b as PlotHandle).__plot,
        color,
        overlay: ctx.rt.meta.overlay,
      })
    }
  }
  return null
}

const TOP_ALERTCONDITION: BuiltinFn = (ctx) => {
  const cond = ctx.bool(0)
  const title = String(ctx.raw(1) ?? 'Alert')
  const message = String(ctx.raw(2) ?? title)
  let entry = ctx.rt.alertConditions.find((a) => a.title === title)
  if (!entry) {
    entry = { title, message, data: [] }
    ctx.rt.alertConditions.push(entry)
  }
  entry.data[ctx.rt.i] = cond === true
  return null
}

const TOP_ALERT: BuiltinFn = (ctx) => {
  const message = ctx.raw(0)
  if (ctx.rt.isLastBar && message !== null) {
    ctx.rt.firedAlerts.push({ message: String(message), index: ctx.rt.i })
  }
  return null
}

function strategyMeta(ctx: BuiltinCtx) {
  const title = String(ctx.raw(0) ?? 'Strategy')
  const shortTitle = String(ctx.raw(1, 'shorttitle') ?? title)
  const overlay = Boolean(ctx.raw(2, 'overlay') ?? false)
  ctx.rt.meta.title = title
  ctx.rt.meta.shortTitle = shortTitle
  ctx.rt.meta.overlay = overlay
  ctx.rt.meta.kind = 'strategy'
  const ic = ctx.num(3, 'initial_capital', 10000)
  if (ic !== null) ctx.rt.meta.initialCapital = ic
  const comm = ctx.num(4, 'commission_value', 0.05)
  if (comm !== null) ctx.rt.meta.commissionPct = comm
  const pyr = ctx.num(5, 'pyramiding', 0)
  if (pyr !== null) ctx.rt.meta.pyramiding = pyr
  return null
}

// ---------- top-level helpers ----------

function nzFn(ctx: BuiltinCtx): PineValue {
  const v = ctx.raw(0)
  if (na(v)) return ctx.has(1) ? ctx.raw(1) : 0
  return v
}

function naFn(ctx: BuiltinCtx): PineValue {
  return na(ctx.raw(0))
}

// ---------- Registries ----------

export const NS_TA: Record<string, BuiltinFn> = {
  sma: taSma,
  ema: taEma,
  rma: taRma,
  wma: taWma,
  hma: taHma,
  vwma: taVwma,
  rsi: taRsi,
  macd: taMacd,
  stoch: taStoch,
  atr: taAtr,
  tr: taTr,
  stdev: taStdev,
  deviation: taStdev,
  bb: taBb,
  bbw: (c) => {
    const src = c.num(0)
    const len = Math.max(1, c.int(1, undefined, 20) ?? 20)
    const mult = c.num(2, undefined, 2) ?? 2
    if (!c.state.data) c.state.data = { win: [] as number[] }
    const d = c.state.data as { win: number[] }
    if (src === null) return null
    pushWindow(d.win, src, len)
    if (!windowHas(d.win, len)) return null
    const mean = windowMean(d.win)!
    let sq = 0
    for (const x of d.win) sq += (x - mean) * (x - mean)
    const sd = Math.sqrt(sq / len)
    return mean === 0 ? null : (4 * sd) / mean
  },
  supertrend: taSupertrend,
  crossover: taCrossover,
  crossunder: taCrossunder,
  cross: taCross,
  highest: windowFn('max'),
  lowest: windowFn('min'),
  change: taChange,
  mom: taChange,
  cum: taCum,
  vwap: taVwap,
  barssince: taBarssince,
  since: taBarssince,
  valuewhen: taValuewhen,
  rising: trendFn(1),
  falling: trendFn(-1),
  linreg: taLinreg,
  obv: taObv,
  fixnan: taFixnan,
  cci: taCci,
  mfi: taMfi,
  wpr: taWpr,
  roc: taRoc,
  sar: taSar,
  kc: taKc,
  dmi: taDmi,
  pivothigh: pivotFn('high'),
  pivotlow: pivotFn('low'),
}

export { NS_MATH, NS_STR, NS_COLOR, NS_INPUT }

export const TOPLEVEL: Record<string, BuiltinFn> = {
  plot: TOP_PLOT,
  plotshape: TOP_PLOTSHAPE,
  plotchar: TOP_PLOTSHAPE,
  plotarrow: TOP_PLOTSHAPE,
  hline: TOP_HLINE,
  bgcolor: TOP_BGCOLOR,
  barcolor: TOP_BARCOLOR,
  fill: TOP_FILL,
  alertcondition: TOP_ALERTCONDITION,
  alert: TOP_ALERT,
  nz: nzFn,
  na: naFn,
  fixnan: taFixnan,
  max: NS_MATH.max,
  min: NS_MATH.min,
  abs: NS_MATH.abs,
  pow: NS_MATH.pow,
  sqrt: NS_MATH.sqrt,
  round: NS_MATH.round,
  floor: NS_MATH.floor,
  ceil: NS_MATH.ceil,
  log: NS_MATH.log,
  exp: NS_MATH.exp,
  sign: NS_MATH.sign,
  avg: NS_MATH.avg,
  indicator: (ctx) => {
    const title = String(ctx.raw(0) ?? 'Indicator')
    const shortTitle = String(ctx.raw(1, 'shorttitle') ?? title)
    const overlay = Boolean(ctx.raw(2, 'overlay') ?? false)
    ctx.rt.meta.title = title
    ctx.rt.meta.shortTitle = shortTitle
    ctx.rt.meta.overlay = overlay
    ctx.rt.meta.kind = 'indicator'
    const fmt = ctx.named('format')?.value
    if (typeof fmt === 'string') ctx.rt.meta.format = fmt
    const prec = ctx.named('precision')?.value
    if (typeof prec === 'number') ctx.rt.meta.precision = prec
    return null
  },
  strategy: strategyMeta,
}

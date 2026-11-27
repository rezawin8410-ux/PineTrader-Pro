// Engine test suite — run with: bun run scripts/test-engine.ts
import { runPineScript } from '../src/lib/pine/engine'
import type { Bar } from '../src/lib/pine/types'

// Build synthetic OHLCV data (random walk)
function makeBars(n: number): Bar[] {
  let price = 100
  const bars: Bar[] = []
  let seed = 42
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const t0 = Math.floor(Date.now() / 1000) - n * 3600
  for (let i = 0; i < n; i++) {
    const change = (rand() - 0.5) * 2
    const open = price
    const close = price + change
    const high = Math.max(open, close) + rand()
    const low = Math.min(open, close) - rand()
    const volume = 1000 + rand() * 5000
    bars.push({ time: t0 + i * 3600, open, high, low, close, volume })
    price = close
  }
  return bars
}

const bars = makeBars(500)

interface TestCase {
  name: string
  code: string
  check: (r: ReturnType<typeof runPineScript>, log: (s: string) => void, self?: TestCase) => boolean
}

const tests: TestCase[] = [
  {
    name: 'SMA + EMA overlay indicator',
    code: `//@version=5
indicator("MAs", overlay=true)
len = input.int(20, "Length")
plot(ta.sma(close, len), "SMA", color=color.orange, linewidth=2)
plot(ta.ema(close, 50), "EMA", color=color.blue)
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const sma = r.plots.find((p) => p.title === 'SMA')
      const ema = r.plots.find((p) => p.title === 'EMA')
      if (!sma || !ema) return log('missing plots'), false
      const lastSma = sma.data[499]
      const lastClose = bars[499].close
      if (lastSma === null) return log('sma null'), false
      if (Math.abs(lastSma! - lastClose) > 20) return log(`sma ${lastSma} vs close ${lastClose}`), false
      return true
    },
  },
  {
    name: 'RSI with hline and shapes',
    code: `//@version=5
indicator("RSI", overlay=false)
len = input.int(14, "Length", minval=1)
r = ta.rsi(close, len)
plot(r, "RSI", color=color.purple)
hline(70, "OB", color=color.red)
hline(30, "OS", color=color.green)
plotshape(r > 70, "OB shape", style=shape.triangledown, location=location.abovebar, color=color.red)
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const rsi = r.plots[0]
      const last = rsi.data[499]
      if (last === null || last < 0 || last > 100) return log(`bad rsi ${last}`), false
      if (r.hlines.length !== 2) return log('missing hlines'), false
      if (!r.shapes.length) return log('no shapes'), false
      return true
    },
  },
  {
    name: 'MACD tuple destructuring',
    code: `//@version=5
indicator("MACD")
[macdLine, signalLine, hist] = ta.macd(close, 12, 26, 9)
plot(macdLine, "MACD", color=color.blue)
plot(signalLine, "Signal", color=color.orange)
plot(hist, "Hist", style=plot.style_histogram, color=hist >= 0 ? color.green : color.red)
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      if (r.plots.length !== 3) return log(`plots ${r.plots.length}`), false
      const hist = r.plots[2]
      if (hist.style !== 'histogram') return log('style wrong'), false
      return true
    },
  },
  {
    name: 'if/else + var state',
    code: `//@version=5
indicator("Counter")
var int count = 0
if close > open
    count := count + 1
plot(count, "count")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const v = r.plots[0].data[499]
      if (v === null || v <= 0) return log(`count=${v}`), false
      log(`count=${v}`)
      return true
    },
  },
  {
    name: 'EMA cross strategy + backtest',
    code: `//@version=5
strategy("EMA Cross", overlay=true, initial_capital=10000)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.close("Long")
strategy.exit("Exit", "Long", stop=close * 0.97, limit=close * 1.08)
plot(fast, "Fast")
plot(slow, "Slow")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      if (!r.strategy) return log('no strategy report'), false
      const s = r.strategy
      log(
        `trades=${s.totalTrades} winRate=${s.winRate.toFixed(1)}% net=${s.netProfitPct.toFixed(2)}% maxDD=${s.maxDrawdownPct.toFixed(1)}%`
      )
      if (s.totalTrades === 0) return log('no trades'), false
      if (s.equityCurve.length !== 500) return log(`equity len ${s.equityCurve.length}`), false
      return true
    },
  },
  {
    name: 'Bollinger Bands with fill',
    code: `//@version=5
indicator("BB", overlay=true)
basis = ta.sma(close, 20)
dev = 2 * ta.stdev(close, 20)
upper = basis + dev
lower = basis - dev
pU = plot(upper, "Upper", color=color.blue)
pL = plot(lower, "Lower", color=color.blue)
fill(pU, pL, color=color.new(color.blue, 92))
plot(basis, "Basis", color=color.orange)
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      if (r.plots.length !== 3) return log(`plots ${r.plots.length}`), false
      if (r.fills.length !== 1) return log('no fill'), false
      return true
    },
  },
  {
    name: 'Supertrend',
    code: `//@version=5
indicator("Supertrend", overlay=true)
factor = input.float(3.0, "Factor")
len = input.int(10, "ATR")
[supertrend, direction] = ta.supertrend(factor, len)
plot(direction < 0 ? supertrend : na, "Up", color=color.green, linewidth=2)
plot(direction > 0 ? supertrend : na, "Down", color=color.red, linewidth=2)
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const up = r.plots[0]
      if (up === undefined) return log('no plot'), false
      let hasVal = false
      for (const v of up.data) if (v !== null) hasVal = true
      if (!hasVal) return log('supertrend never computed'), false
      return true
    },
  },
  {
    name: 'User functions',
    code: `//@version=5
indicator("Funcs")
double(x) => x * 2
mySum(a, b) =>
    c = a + b
    c * 10
plot(double(21), "d")
plot(mySum(3, 4), "s")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const d = r.plots[0].data[499]
      const s = r.plots[1].data[499]
      if (d !== 42) return log(`d=${d}`), false
      if (s !== 70) return log(`s=${s}`), false
      return true
    },
  },
  {
    name: 'alertcondition + history indexing',
    code: `//@version=5
indicator("Hist")
c = close[1]
roc = (close - close[5]) / close[5] * 100
plot(roc, "ROC")
alertcondition(ta.crossover(close, close[1]), "Up", "Price crossed up")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      if (r.alertConditions.length !== 1) return log('no alertcondition'), false
      const roc = r.plots[0].data[499]
      if (roc === null) return log('roc null'), false
      return true
    },
  },
  {
    name: 'for loop + bgcolor + input.string options',
    code: `//@version=5
indicator("Loop")
maType = input.string("EMA", "Type", options=["EMA", "SMA"])
len = 10
sum = 0.0
for i = 0 to len - 1
    sum := sum + close[i]
avg = sum / len
plot(avg, "Custom avg")
bgcolor(close > avg ? color.new(color.green, 85) : na)
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const bgCount = r.bgcolors.filter((b) => b !== null).length
      if (bgCount === 0) return log('no bgcolor'), false
      log(`bg bars: ${bgCount}`)
      return true
    },
  },
  {
    name: 'vwap + linreg + obv + barssince + valuewhen',
    code: `//@version=5
indicator("Misc")
plot(ta.vwap, "VWAP")
plot(ta.linreg(close, 20, 0), "LinReg")
plot(ta.obv, "OBV")
bs = ta.barssince(close > close[1])
plot(bs, "BS")
vw = ta.valuewhen(close > open, close, 0)
plot(vw, "VW")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      return true
    },
  },
  {
    name: 'ternary + not + and/or + change',
    code: `//@version=5
indicator("Logic")
a = close > open and not (close < 50)
b = close > 100 or close < 90
c = a ? 1 : b ? 2 : 3
plot(c, "c")
chg = ta.change(close, 1)
plot(chg, "chg")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      return true
    },
  },
  {
    name: 'syntax error reporting',
    code: `//@version=5
indicator("Broken")
x = close +
plot(x)
`,
    check: (r, log) => {
      if (r.ok) return log('should have failed'), false
      log(`error at line ${r.error?.line}: ${r.error?.message}`)
      return r.error !== undefined
    },
  },
  {
    name: 'param overrides',
    code: `//@version=5
indicator("Params")
len = input.int(20, "Length")
plot(ta.sma(close, len), "SMA")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      if (r.inputs.length !== 1) return log('inputs missing'), false
      if (r.inputs[0].defval !== 20) return log('defval wrong'), false
      return true
    },
  },
  {
    name: 'new ta functions: cci/mfi/wpr/roc/sar/kc/dmi/pivots',
    code: `//@version=5
indicator("New TA")
c = ta.cci(close, 20)
m = ta.mfi(hlc3, 14)
w = ta.wpr(14)
rc = ta.roc(close, 10)
sr = ta.sar(0.02, 0.02, 0.2)
[kcU, kcM, kcL] = ta.kc(close, 20, 2)
[diP, diM, adx] = ta.dmi(14, 14)
ph = ta.pivothigh(high, 3, 3)
pl = ta.pivotlow(low, 3, 3)
plot(c, "CCI")
plot(m, "MFI")
plot(w, "WPR")
plot(rc, "ROC")
plot(sr, "SAR")
plot(kcU, "KCu")
plot(diP, "+DI")
plot(adx, "ADX")
plot(ph, "PH")
plot(pl, "PL")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const last = (i: number) => r.plots[i]?.data[r.plots[i].data.length - 1]
      log(
        `cci=${last(0)?.toFixed(1)} mfi=${last(1)?.toFixed(1)} wpr=${last(2)?.toFixed(1)} roc=${last(3)?.toFixed(2)} sar=${last(4)?.toFixed(2)} adx=${last(7)?.toFixed(1)}`
      )
      for (let i = 0; i < 8; i++) {
        const v = last(i)
        if (v === null || v === undefined || Number.isNaN(v)) return log(`plot ${i} na at last bar`), false
      }
      const mfi = last(1)!
      if (mfi < 0 || mfi > 100) return log('mfi out of range'), false
      const wpr = last(2)!
      if (wpr > 0 || wpr < -100) return log('wpr out of range'), false
      const adx = last(7)!
      if (adx < 0 || adx > 100) return log('adx out of range'), false
      return true
    },
  },
  {
    name: 'request.security MTF (resampled daily EMA)',
    code: `//@version=5
indicator("MTF", overlay=true)
dEma = request.security(syminfo.tickerid, "1D", ta.ema(close, 10))
[dEma2, dRsi] = request.security(syminfo.tickerid, "D", [ta.ema(close, 5), ta.rsi(close, 14)])
plot(dEma, "DEMA")
plot(dEma2, "DEMA2")
plot(dRsi, "DRSI")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const de = r.plots[0]?.data
      const drsi = r.plots[2]?.data
      if (!de || !drsi) return log('plots missing'), false
      const lastDe = de[de.length - 1]
      const lastRsi = drsi[drsi.length - 1]
      log(`dEma=${lastDe?.toFixed(2)} dRsi=${lastRsi?.toFixed(1)}`)
      if (lastDe === null || lastDe === undefined) return log('dEma na'), false
      if (lastRsi === null || lastRsi === undefined) return log('dRsi na'), false
      if (lastRsi < 0 || lastRsi > 100) return log('rsi out of range'), false
      // daily EMA should be close in magnitude to the hourly close
      const close = bars[bars.length - 1].close
      if (Math.abs(lastDe - close) / close > 0.3) return log(`dEma too far from close ${close}`), false
      return true
    },
  },
  {
    name: 'array literal expression',
    code: `//@version=5
indicator("Arr")
pair = [ta.sma(close, 5), ta.sma(close, 10)]
[a, b] = pair
plot(a, "A")
plot(b, "B")
`,
    check: (r, log) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const a = r.plots[0]?.data[r.plots[0].data.length - 1]
      const b = r.plots[1]?.data[r.plots[1].data.length - 1]
      log(`a=${a?.toFixed(2)} b=${b?.toFixed(2)}`)
      return a !== null && b !== null && a !== undefined && b !== undefined
    },
  },
  {
    name: 'backtest settings: commission/slippage/position sizing',
    code: `//@version=5
strategy("BT Settings", overlay=true, initial_capital=10000)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("L", strategy.long)
if ta.crossunder(fast, slow)
    strategy.entry("S", strategy.short)
`,
    check: (r, log, t) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const s1 = r.strategy
      if (!s1) return log('no strategy report'), false
      // run again with 0.1% commission + 0.05% slippage
      const r2 = runPineScript(t.code, bars, {
        symbol: 'BTCUSDT',
        timeFrame: '1h',
        backtest: { commissionPct: 0.1, slippagePct: 0.05, positionMode: 'percent', positionValue: 100, initialCapital: 10000 },
      })
      const s2 = r2.strategy
      if (!s2) return log('no strategy 2'), false
      log(`base net=${s1.netProfitPct.toFixed(2)}% comm2=${s2.commissionPaid.toFixed(1)} net2=${s2.netProfitPct.toFixed(2)}%`)
      if (s2.commissionPaid <= 0) return log('commission not charged'), false
      if (s2.netProfitPct > s1.netProfitPct) return log('costs should reduce profit'), false
      if (s2.buyHoldPct === 0) return log('buyHold missing'), false
      if (s2.exposurePct <= 0) return log('exposure missing'), false
      // fixed sizing
      const r3 = runPineScript(t.code, bars, {
        symbol: 'BTCUSDT',
        timeFrame: '1h',
        backtest: { positionMode: 'fixed', positionValue: 5000 },
      })
      if (!r3.strategy) return log('fixed mode failed'), false
      log(`fixed net=${r3.strategy.netProfitPct.toFixed(2)}%`)
      return true
    },
  },
  {
    name: 'debug vars export',
    code: `//@version=5
indicator("Debug")
len = input.int(14, "Len")
myEma = ta.ema(close, len)
flag = close > myEma
plot(myEma)
`,
    check: (r, log, t) => {
      if (!r.ok) return log('error: ' + JSON.stringify(r.error)), false
      const r2 = runPineScript(t.code, bars, { symbol: 'BTCUSDT', timeFrame: '1h', debug: true })
      const vars = r2.debugVars ?? []
      const names = vars.map((v) => v.name)
      log(`vars=[${names.join(',')}]`)
      const ema = vars.find((v) => v.name === 'myEma')
      const flag = vars.find((v) => v.name === 'flag')
      if (!ema) return log('myEma missing'), false
      if (!flag) return log('flag missing'), false
      if (typeof ema.last !== 'number') return log('ema last not number'), false
      return true
    },
  },
]

let pass = 0
let fail = 0
for (const t of tests) {
  const r = runPineScript(t.code, bars, { symbol: 'BTCUSDT', timeFrame: '1h' })
  let result = false
  let out = ''
  try {
    result = t.check(r, (s) => (out += s), t)
  } catch (e) {
    out += ' threw: ' + (e as Error).message
  }
  const status = result ? 'PASS' : 'FAIL'
  if (result) pass++
  else fail++
  console.log(`${status}  ${t.name}  ${out} (${r.runtimeMs}ms)`)
  if (!result && r.error) console.log(`   error: line ${r.error.line}: ${r.error.message}`)
}
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)

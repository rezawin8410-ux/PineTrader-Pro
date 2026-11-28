// Verify AI-generated scripts compile in the Pine engine
import { runPineScript } from '../src/lib/pine/engine'
import type { Bar } from '../src/lib/pine/types'

// deterministic synthetic bars (same pattern as test-templates)
const bars: Bar[] = []
let p = 100
for (let i = 0; i < 500; i++) {
  const drift = Math.sin(i / 22) * 1.6 + Math.sin(i / 7) * 0.5
  const o = p
  p = Math.max(5, p + drift + Math.sin(i * 13.7) * 0.3)
  const c = p
  bars.push({
    time: 1700000000 + i * 3600,
    open: o,
    high: Math.max(o, c) + 0.4,
    low: Math.min(o, c) - 0.4,
    close: c,
    volume: 1000 + Math.abs(Math.sin(i / 5)) * 800,
  })
}

const improvedCoachScript = `//@version=5
strategy("VWAP Cross", "VWAP-S", overlay=true, initial_capital=10000)

// اضافه کردن فیلتر رژیم بازار
regimeFilter = ta.ema(close, 200)
inUptrend = close > regimeFilter

atrVal = ta.atr(14)

minBarsBetweenTrades = input.int(3, "Min Bars", minval=1, maxval=10)
barsSinceTrade = ta.barssince(strategy.opentrades > 0)
allowTrade = barsSinceTrade >= minBarsBetweenTrades

slPct = input.float(2.5, "Stop Loss %", step=0.25)
tpPct = input.float(5.0, "Take Profit %", step=0.25)

v = ta.vwap

if ta.crossover(close, v) and inUptrend and allowTrade
    strategy.entry("Long", strategy.long)
if ta.crossunder(close, v)
    strategy.close("Long")

if tpPct > 0
    strategy.exit("L-Stop", "Long", stop=strategy.position_avg_price * (1 - slPct / 100), limit=strategy.position_avg_price * (1 + tpPct / 100))
else
    strategy.exit("L-Stop", "Long", stop=strategy.position_avg_price * (1 - slPct / 100))

plot(v, "VWAP", color=color.yellow, linewidth=2)
plotshape(ta.crossover(close, v) and inUptrend and allowTrade, "Entry", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)`

const fixedScript = `//@version=5
indicator("Broken Test")
len = input.int(14, "Len")
x = ta.rsi(close, len) * 2
y = x * 2
plot(y)`

const generatedScript = `//@version=5
indicator("EMA Cross Signal", "EMA Cross", overlay=true)

ema1_len = input.int(20, title="EMA 1 Length", minval=1, maxval=200)
ema2_len = input.int(50, title="EMA 2 Length", minval=1, maxval=200)

ema1 = ta.ema(close, ema1_len)
ema2 = ta.ema(close, ema2_len)

plot(ema1, title="EMA 1", color=color.new(color.blue, 0), linewidth=2)
plot(ema2, title="EMA 2", color=color.new(color.red, 0), linewidth=2)

cross_up = ta.crossover(ema1, ema2)
cross_down = ta.crossunder(ema2, ema1)

plotshape(cross_up, title="Buy Signal", style=shape.triangleup, location=location.belowbar, color=color.green)
plotshape(cross_down, title="Sell Signal", style=shape.triangledown, location=location.abovebar, color=color.red)

bgcolor(cross_up ? color.new(color.green, 90) : cross_down ? color.new(color.red, 90) : na)`

let fail = 0
for (const [name, code] of [
  ['AI-coach-improved-strategy', improvedCoachScript],
  ['AI-fix-applied', fixedScript],
  ['AI-generated-indicator', generatedScript],
] as [string, string][]) {
  const r = runPineScript(code, bars, { symbol: 'BTCUSDT', timeFrame: '1h' })
  const ok = r.ok
  if (!ok) fail++
  console.log(
    ok
      ? `PASS ${name} — kind=${r.meta.kind} plots=${r.plots.length} trades=${r.strategy?.totalTrades ?? '-'} ${r.runtimeMs}ms`
      : `FAIL ${name} — ${r.error?.message} (line ${r.error?.line})`
  )
}
console.log(fail === 0 ? 'ALL AI SCRIPTS COMPILE ✓' : `${fail} FAILED`)
process.exit(fail === 0 ? 0 : 1)

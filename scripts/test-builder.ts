// Verify every VisualBuilder code template compiles in the Pine engine.
// Templates mirror src/components/panels/VisualBuilder.tsx buildCode() with default params.
import { runPineScript } from '../src/lib/pine/engine'
import type { Bar } from '../src/lib/pine/types'

const bars: Bar[] = []
let p = 42000
for (let i = 0; i < 500; i++) {
  const o = p
  p = Math.max(1000, p * (1 + Math.sin(i / 19) * 0.004 + Math.sin(i / 5) * 0.0015))
  const c = p
  bars.push({
    time: 1700000000 + i * 3600,
    open: o,
    high: Math.max(o, c) * 1.002,
    low: Math.min(o, c) * 0.998,
    close: c,
    volume: 800 + Math.abs(Math.sin(i / 6)) * 900,
  })
}

// defaults from BuilderState DEFAULTS: length 21, fast 9, slow 21, signal 9, mult 2,
// ob 70, os 30, stopLoss 3, takeProfit 6, lineWidth 2, colors #00BCD4/#FF9800
const L = 21, F = 9, SL = 21, SG = 9, MULT = 2, OB = 70, OS = 30, STOP = 3, TP = 6, LW = 2
const C1 = '00BCD4', C2 = 'FF9800'
const exits = (side: 'L' | 'S') =>
  side === 'L'
    ? `strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - ${STOP} / 100), limit=strategy.position_avg_price * (1 + ${TP} / 100))`
    : `strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + ${STOP} / 100), limit=strategy.position_avg_price * (1 - ${TP} / 100))`

const TEMPLATES: Record<string, string> = {
  vwap: `//@version=5
indicator("VWAP", "VWAP", overlay=true)
src = input.source(hlc3, "Source")
sdLen = input.int(${L}, "Stdev Length")
mult = input.float(${MULT}, "Bands Multiplier", step=0.1)
v = ta.vwap(src)
sd = ta.stdev(close, sdLen)
upper = v + sd * mult
lower = v - sd * mult
pU = plot(upper, "Upper", color=color.new(#${C1}, 60))
pL = plot(lower, "Lower", color=color.new(#${C1}, 60))
fill(pU, pL, color=color.new(#${C1}, 94))
plot(v, "VWAP", color=color.new(#${C2}, 0), linewidth=${LW})
alertcondition(ta.crossover(close, v), "Above VWAP", "Price crossed above VWAP")
alertcondition(ta.crossunder(close, v), "Below VWAP", "Price crossed below VWAP")
`,
  ichimoku: `//@version=5
indicator("Ichimoku", "Ichimoku", overlay=true)
convLen = input.int(${F}, "Tenkan Length")
baseLen = input.int(${SL}, "Kijun Length")
tenkan = (ta.highest(high, convLen) + ta.lowest(low, convLen)) / 2
kijun = (ta.highest(high, baseLen) + ta.lowest(low, baseLen)) / 2
spanA = (tenkan + kijun) / 2
spanB = (ta.highest(high, baseLen * 2) + ta.lowest(low, baseLen * 2)) / 2
plot(tenkan, "Tenkan", color=color.new(color.blue, 0), linewidth=${LW})
plot(kijun, "Kijun", color=color.new(color.red, 0), linewidth=${LW})
plot(spanA, "Span A", color=color.new(color.green, 70))
plot(spanB, "Span B", color=color.new(color.red, 70))
plotshape(ta.crossover(tenkan, kijun), "TK Cross", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
alertcondition(ta.crossover(tenkan, kijun), "TK Cross", "Tenkan crossed above Kijun")
`,
  keltner: `//@version=5
indicator("Keltner", "Keltner", overlay=true)
atrLen = input.int(14, "ATR Length")
mult = input.float(${MULT}, "Multiplier", step=0.1)
basis = ta.ema(close, ${L})
atr = ta.atr(atrLen)
upper = basis + atr * mult
lower = basis - atr * mult
pU = plot(upper, "Upper", color=color.new(#${C1}, 0))
pL = plot(lower, "Lower", color=color.new(#${C1}, 0))
fill(pU, pL, color=color.new(#${C1}, 92))
plot(basis, "Basis", color=color.new(#${C2}, 0), linewidth=${LW})
alertcondition(ta.crossover(close, upper), "Keltner Break Up", "Price broke above Keltner upper band")
alertcondition(ta.crossunder(close, lower), "Keltner Break Down", "Price broke below Keltner lower band")
`,
  mfi: `//@version=5
indicator("MFI", "MFI", overlay=false)
len = input.int(${L}, "MFI Length")
mfi = ta.mfi(hlc3, len)
plot(mfi, "MFI", color=color.new(#${C1}, 0), linewidth=${LW})
hline(${OB + 20}, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(${OS - 20}, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
hline(50, "Mid", color=color.new(color.gray, 0), linestyle=hline.style_dotted)
bgcolor(mfi > ${OB + 20} ? color.new(color.red, 88) : mfi < ${OS - 20} ? color.new(color.green, 88) : na)
alertcondition(ta.crossunder(mfi, ${OS - 20}), "MFI Oversold", "MFI crossed below oversold")
alertcondition(ta.crossover(mfi, ${OB + 20}), "MFI Overbought", "MFI crossed above overbought")
`,
  cci: `//@version=5
indicator("CCI", "CCI", overlay=false)
src = input.source(close, "Source")
len = input.int(${L}, "CCI Length")
cci = ta.cci(src, len)
plot(cci, "CCI", color=color.new(#${C1}, 0), linewidth=${LW})
hline(100, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(-100, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
hline(0, "Zero", color=color.new(color.gray, 0), linestyle=hline.style_dotted)
plotshape(ta.crossover(cci, -100), "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(ta.crossunder(cci, 100), "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
alertcondition(ta.crossover(cci, -100), "CCI Long", "CCI crossed above -100")
alertcondition(ta.crossunder(cci, 100), "CCI Short", "CCI crossed below 100")
`,
  'macd-strategy': `//@version=5
strategy("MACD Strategy", "MACD-S", overlay=false, initial_capital=10000)
[macdLine, signalLine, hist] = ta.macd(close, ${F}, ${SL}, ${SG})
longCond = ta.crossover(macdLine, signalLine)
shortCond = ta.crossunder(macdLine, signalLine)
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
${exits('L')}
${exits('S')}
plot(macdLine, "MACD", color=color.new(#${C1}, 0), linewidth=${LW})
plot(signalLine, "Signal", color=color.new(#${C2}, 0))
plot(hist, "Hist", style=plot.style_histogram, color=hist >= 0 ? color.new(color.green, 40) : color.new(color.red, 40))
hline(0, "Zero", color=color.new(color.gray, 0), linestyle=hline.style_dotted)
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
`,
  'donchian-strategy': `//@version=5
strategy("Breakout", "BRK", overlay=true, initial_capital=10000)
len = input.int(${L}, "Channel Length")
upper = ta.highest(high, len)
lower = ta.lowest(low, len)
longCond = ta.crossover(close, upper[1])
shortCond = ta.crossunder(close, lower[1])
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
${exits('L')}
${exits('S')}
plot(upper, "Upper", color=color.new(color.green, 30))
plot(lower, "Lower", color=color.new(color.red, 30))
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
alertcondition(longCond, "Breakout Long", "Price broke above Donchian upper channel")
alertcondition(shortCond, "Breakout Short", "Price broke below Donchian lower channel")
`,
  'stoch-strategy': `//@version=5
strategy("Stoch Strategy", "STO-S", overlay=false, initial_capital=10000)
len = input.int(${L}, "Stoch Length")
rawK = ta.stoch(close, high, low, len)
k = ta.sma(rawK, 3)
d = ta.sma(k, 3)
longCond = ta.crossover(k, d) and k < ${OS}
shortCond = ta.crossunder(k, d) and k > ${OB}
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
${exits('L')}
${exits('S')}
plot(k, "%K", color=color.new(#${C1}, 0), linewidth=${LW})
plot(d, "%D", color=color.new(#${C2}, 0))
hline(${OB}, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(${OS}, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
`,
  superstrategy: `//@version=5
strategy("Supertrend Strategy", "ST-S", overlay=true, initial_capital=10000)
factor = input.float(${MULT}, "Factor", step=0.1)
atrLen = input.int(${L}, "ATR Length")
[supertrend, direction] = ta.supertrend(factor, atrLen)
longCond = ta.crossover(direction * -1, 0)
shortCond = ta.crossunder(direction * -1, 0)
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
${exits('L')}
${exits('S')}
plot(direction < 0 ? supertrend : na, "Up", color=color.new(color.green, 0), linewidth=${LW}, style=plot.style_linebr)
plot(direction > 0 ? supertrend : na, "Down", color=color.new(color.red, 0), linewidth=${LW}, style=plot.style_linebr)
plotshape(longCond, "Long", style=shape.labelup, location=location.belowbar, color=color.new(color.green, 0), size=size.small, text="Buy")
plotshape(shortCond, "Short", style=shape.labeldown, location=location.abovebar, color=color.new(color.red, 0), size=size.small, text="Sell")
alertcondition(longCond, "ST Buy", "Supertrend turned bullish")
alertcondition(shortCond, "ST Sell", "Supertrend turned bearish")
`,
}

let failed = 0
for (const [kind, code] of Object.entries(TEMPLATES)) {
  const r = runPineScript(code, bars, { symbol: 'BTCUSDT', timeFrame: '1h' })
  if (!r.ok) {
    failed++
    console.log(`FAIL ${kind}: ${r.error?.message} (line ${r.error?.line})`)
  } else {
    const st = r.strategy
    console.log(
      `PASS ${kind} — plots=${r.meta.plots?.length ?? 0}${st ? ` trades=${st.totalTrades} net=${st.netProfitPct.toFixed(1)}%` : ''}`,
    )
  }
}
console.log(failed === 0 ? 'ALL BUILDER TEMPLATES COMPILE ✓' : `${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)

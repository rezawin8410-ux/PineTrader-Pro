'use client'

// Visual Builder — no-code indicator builder that generates Pine Script v5
import { useMemo, useState } from 'react'
import { useApp } from '@/lib/store/app'
import { PineEditor } from '@/components/PineEditor'
import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Layers, Copy, Wand2, Type } from 'lucide-react'

type BuilderKind =
  | 'ma'
  | 'ma-cross'
  | 'bollinger'
  | 'rsi'
  | 'macd'
  | 'stochastic'
  | 'atr-bands'
  | 'supertrend'
  | 'donchian'
  | 'ema-strategy'
  | 'vwap'
  | 'ichimoku'
  | 'keltner'
  | 'mfi'
  | 'cci'
  | 'macd-strategy'
  | 'donchian-strategy'
  | 'stoch-strategy'
  | 'superstrategy'

interface BuilderState {
  kind: BuilderKind
  name: string
  length: number
  fastLen: number
  slowLen: number
  signalLen: number
  mult: number
  maType: 'EMA' | 'SMA' | 'WMA' | 'HMA'
  color1: string
  color2: string
  lineWidth: number
  showSignals: boolean
  obLevel: number
  osLevel: number
  asStrategy: boolean
  stopLoss: number
  takeProfit: number
}

const DEFAULTS: BuilderState = {
  kind: 'ma',
  name: 'My MA',
  length: 21,
  fastLen: 9,
  slowLen: 21,
  signalLen: 9,
  mult: 2.0,
  maType: 'EMA',
  color1: '#00BCD4',
  color2: '#FF9800',
  lineWidth: 2,
  showSignals: true,
  obLevel: 70,
  osLevel: 30,
  asStrategy: false,
  stopLoss: 3,
  takeProfit: 6,
}

const KINDS: { id: BuilderKind; fa: string; en: string; icon: string }[] = [
  { id: 'ma', fa: 'میانگین متحرک', en: 'Moving Average', icon: '〰' },
  { id: 'ma-cross', fa: 'کراس دو میانگین', en: 'MA Cross', icon: '✕' },
  { id: 'bollinger', fa: 'بولینگر', en: 'Bollinger Bands', icon: '≡' },
  { id: 'rsi', fa: 'RSI', en: 'RSI', icon: '📶' },
  { id: 'macd', fa: 'MACD', en: 'MACD', icon: '📊' },
  { id: 'stochastic', fa: 'استوکاستیک', en: 'Stochastic', icon: '٪' },
  { id: 'atr-bands', fa: 'باندهای ATR', en: 'ATR Bands', icon: '⊢' },
  { id: 'supertrend', fa: 'سوپرترند', en: 'Supertrend', icon: '▲' },
  { id: 'donchian', fa: 'کانال دانچین', en: 'Donchian Channel', icon: '⬍' },
  { id: 'ema-strategy', fa: 'استراتژی کراس EMA', en: 'EMA Cross Strategy', icon: '🤖' },
  { id: 'vwap', fa: 'VWAP + باند', en: 'VWAP + Bands', icon: '◉' },
  { id: 'ichimoku', fa: 'ایچیموکو', en: 'Ichimoku Cloud', icon: '☁' },
  { id: 'keltner', fa: 'کانال کلتنر', en: 'Keltner Channel', icon: '≡' },
  { id: 'mfi', fa: 'شاخص جریان پول', en: 'Money Flow Index', icon: '💧' },
  { id: 'cci', fa: 'CCI', en: 'CCI', icon: '∿' },
  { id: 'macd-strategy', fa: 'استراتژی MACD', en: 'MACD Strategy', icon: '🤖' },
  { id: 'donchian-strategy', fa: 'استراتژی شکست کانال', en: 'Breakout Strategy', icon: '🚀' },
  { id: 'stoch-strategy', fa: 'استراتژی استوکاستیک', en: 'Stoch Strategy', icon: '🤖' },
  { id: 'superstrategy', fa: 'استراتژی سوپرترند', en: 'Supertrend Strategy', icon: '🤖' },
]

function maFn(type: string): string {
  return type.toLowerCase()
}

function buildCode(s: BuilderState): string {
  const L = Math.max(1, Math.round(s.length))
  const F = Math.max(1, Math.round(s.fastLen))
  const SL = Math.max(1, Math.round(s.slowLen))
  const SG = Math.max(1, Math.round(s.signalLen))
  const c1 = s.color1
  const c2 = s.color2
  const name = s.name.replace(/"/g, '') || 'Builder'

  switch (s.kind) {
    case 'ma':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
len = input.int(${L}, "Length")
src = input.source(close, "Source")
ma = ta.${maFn(s.maType)}(src, len)
plot(ma, "MA", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
`
    case 'ma-cross': {
      const strategyPart = s.asStrategy
        ? `
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 + ${s.takeProfit} / 100))
strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 - ${s.takeProfit} / 100))
`
        : ''
      return `//@version=5
${s.asStrategy ? `strategy("${name}", "${name}", overlay=true, initial_capital=10000)` : `indicator("${name}", "${name}", overlay=true)`}
fast = ta.${maFn(s.maType)}(close, ${F})
slow = ta.${maFn(s.maType)}(close, ${SL})
longCond = ta.crossover(fast, slow)
shortCond = ta.crossunder(fast, slow)
plot(fast, "Fast", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
plot(slow, "Slow", color=color.new(#${c2.slice(1)}, 0), linewidth=${s.lineWidth})${
        s.showSignals
          ? `
plotshape(longCond, "Bull", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Bear", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)`
          : ''
      }
alertcondition(longCond, "Bull Cross", "Fast MA crossed above slow MA")
alertcondition(shortCond, "Bear Cross", "Fast MA crossed below slow MA")${strategyPart}`
    }
    case 'bollinger':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
len = input.int(${L}, "Length")
mult = input.float(${s.mult}, "Multiplier", step=0.1)
basis = ta.sma(close, len)
dev = mult * ta.stdev(close, len)
upper = basis + dev
lower = basis - dev
pU = plot(upper, "Upper", color=color.new(#${c1.slice(1)}, 0))
pL = plot(lower, "Lower", color=color.new(#${c1.slice(1)}, 0))
fill(pU, pL, color=color.new(#${c1.slice(1)}, 92))
plot(basis, "Basis", color=color.new(#${c2.slice(1)}, 0), linewidth=1)
`
    case 'rsi': {
      const strategyPart = s.asStrategy
        ? `
if ta.crossunder(rsi, ${s.osLevel})
    strategy.entry("Long", strategy.long)
if rsi > ${Math.round((s.osLevel + s.obLevel) / 2)}
    strategy.close("Long")
strategy.exit("Stop", "Long", stop=strategy.position_avg_price * (1 - ${s.stopLoss} / 100))
`
        : ''
      return `//@version=5
${s.asStrategy ? `strategy("${name}", "${name}", overlay=false, initial_capital=10000)` : `indicator("${name}", "${name}", overlay=false)`}
len = input.int(${L}, "RSI Length")
rsi = ta.rsi(close, len)
plot(rsi, "RSI", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
hline(${s.obLevel}, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(${s.osLevel}, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
bgcolor(rsi > ${s.obLevel} ? color.new(color.red, 88) : rsi < ${s.osLevel} ? color.new(color.green, 88) : na)
alertcondition(ta.crossunder(rsi, ${s.osLevel}), "RSI Oversold", "RSI crossed below oversold level")
alertcondition(ta.crossover(rsi, ${s.obLevel}), "RSI Overbought", "RSI crossed above overbought level")${strategyPart}`
    }
    case 'macd':
      return `//@version=5
indicator("${name}", "${name}", overlay=false)
[macdLine, signalLine, hist] = ta.macd(close, ${F}, ${SL}, ${SG})
plot(macdLine, "MACD", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
plot(signalLine, "Signal", color=color.new(#${c2.slice(1)}, 0), linewidth=${s.lineWidth})
plot(hist, "Hist", style=plot.style_histogram, color=hist >= 0 ? color.new(color.green, 40) : color.new(color.red, 40))
hline(0, "Zero", color=color.new(color.gray, 0), linestyle=hline.style_dotted)
alertcondition(ta.crossover(macdLine, signalLine), "MACD Bullish", "MACD crossed above signal")
alertcondition(ta.crossunder(macdLine, signalLine), "MACD Bearish", "MACD crossed below signal")
`
    case 'stochastic':
      return `//@version=5
indicator("${name}", "${name}", overlay=false)
rawK = ta.stoch(close, high, low, ${L})
k = ta.sma(rawK, 3)
d = ta.sma(k, 3)
plot(k, "%K", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
plot(d, "%D", color=color.new(#${c2.slice(1)}, 0))
hline(${s.obLevel}, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(${s.osLevel}, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
`
    case 'atr-bands':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
basis = ta.${maFn(s.maType)}(close, ${L})
atr = ta.atr(14)
upper = basis + atr * ${s.mult}
lower = basis - atr * ${s.mult}
plot(basis, "Basis", color=color.new(#${c2.slice(1)}, 0), linewidth=${s.lineWidth})
plot(upper, "Upper", color=color.new(#${c1.slice(1)}, 0))
plot(lower, "Lower", color=color.new(#${c1.slice(1)}, 0))
`
    case 'supertrend':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
factor = input.float(${s.mult}, "Factor", step=0.1)
[supertrend, direction] = ta.supertrend(factor, ${L})
plot(direction < 0 ? supertrend : na, "Up", color=color.new(color.green, 0), linewidth=${s.lineWidth}, style=plot.style_linebr)
plot(direction > 0 ? supertrend : na, "Down", color=color.new(color.red, 0), linewidth=${s.lineWidth}, style=plot.style_linebr)
buySig = ta.crossover(direction * -1, 0)
sellSig = ta.crossunder(direction * -1, 0)
plotshape(buySig, "Buy", style=shape.labelup, location=location.belowbar, color=color.new(color.green, 0), size=size.small, text="Buy")
plotshape(sellSig, "Sell", style=shape.labeldown, location=location.abovebar, color=color.new(color.red, 0), size=size.small, text="Sell")
alertcondition(buySig, "ST Buy", "Supertrend turned bullish")
alertcondition(sellSig, "ST Sell", "Supertrend turned bearish")
`
    case 'donchian':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
hh = ta.highest(high, ${L})
ll = ta.lowest(low, ${L})
mid = (hh + ll) / 2
plot(hh, "Upper", color=color.new(color.green, 0))
plot(ll, "Lower", color=color.new(color.red, 0))
plot(mid, "Mid", color=color.new(#${c1.slice(1)}, 0), style=plot.style_circles)
`
    case 'ema-strategy':
      return `//@version=5
strategy("${name}", "${name}", overlay=true, initial_capital=10000)
fast = ta.ema(close, ${F})
slow = ta.ema(close, ${SL})
longCond = ta.crossover(fast, slow)
shortCond = ta.crossunder(fast, slow)
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 + ${s.takeProfit} / 100))
strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 - ${s.takeProfit} / 100))
plot(fast, "Fast", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
plot(slow, "Slow", color=color.new(#${c2.slice(1)}, 0), linewidth=${s.lineWidth})
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
`
    case 'vwap':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
src = input.source(hlc3, "Source")
sdLen = input.int(${L}, "Stdev Length")
mult = input.float(${s.mult}, "Bands Multiplier", step=0.1)
v = ta.vwap(src)
sd = ta.stdev(close, sdLen)
upper = v + sd * mult
lower = v - sd * mult
pU = plot(upper, "Upper", color=color.new(#${c1.slice(1)}, 60))
pL = plot(lower, "Lower", color=color.new(#${c1.slice(1)}, 60))
fill(pU, pL, color=color.new(#${c1.slice(1)}, 94))
plot(v, "VWAP", color=color.new(#${c2.slice(1)}, 0), linewidth=${s.lineWidth})
alertcondition(ta.crossover(close, v), "Above VWAP", "Price crossed above VWAP")
alertcondition(ta.crossunder(close, v), "Below VWAP", "Price crossed below VWAP")
`
    case 'ichimoku':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
convLen = input.int(${F}, "Tenkan Length")
baseLen = input.int(${SL}, "Kijun Length")
tenkan = (ta.highest(high, convLen) + ta.lowest(low, convLen)) / 2
kijun = (ta.highest(high, baseLen) + ta.lowest(low, baseLen)) / 2
spanA = (tenkan + kijun) / 2
spanB = (ta.highest(high, baseLen * 2) + ta.lowest(low, baseLen * 2)) / 2
plot(tenkan, "Tenkan", color=color.new(color.blue, 0), linewidth=${s.lineWidth})
plot(kijun, "Kijun", color=color.new(color.red, 0), linewidth=${s.lineWidth})
plot(spanA, "Span A", color=color.new(color.green, 70))
plot(spanB, "Span B", color=color.new(color.red, 70))
plotshape(ta.crossover(tenkan, kijun), "TK Cross", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
alertcondition(ta.crossover(tenkan, kijun), "TK Cross", "Tenkan crossed above Kijun")
`
    case 'keltner':
      return `//@version=5
indicator("${name}", "${name}", overlay=true)
atrLen = input.int(14, "ATR Length")
mult = input.float(${s.mult}, "Multiplier", step=0.1)
basis = ta.${maFn(s.maType)}(close, ${L})
atr = ta.atr(atrLen)
upper = basis + atr * mult
lower = basis - atr * mult
pU = plot(upper, "Upper", color=color.new(#${c1.slice(1)}, 0))
pL = plot(lower, "Lower", color=color.new(#${c1.slice(1)}, 0))
fill(pU, pL, color=color.new(#${c1.slice(1)}, 92))
plot(basis, "Basis", color=color.new(#${c2.slice(1)}, 0), linewidth=${s.lineWidth})
alertcondition(ta.crossover(close, upper), "Keltner Break Up", "Price broke above Keltner upper band")
alertcondition(ta.crossunder(close, lower), "Keltner Break Down", "Price broke below Keltner lower band")
`
    case 'mfi':
      return `//@version=5
indicator("${name}", "${name}", overlay=false)
len = input.int(${L}, "MFI Length")
mfi = ta.mfi(hlc3, len)
plot(mfi, "MFI", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
hline(${s.obLevel + 20}, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(${s.osLevel - 20}, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
hline(50, "Mid", color=color.new(color.gray, 0), linestyle=hline.style_dotted)
bgcolor(mfi > ${s.obLevel + 20} ? color.new(color.red, 88) : mfi < ${s.osLevel - 20} ? color.new(color.green, 88) : na)
alertcondition(ta.crossunder(mfi, ${s.osLevel - 20}), "MFI Oversold", "MFI crossed below oversold")
alertcondition(ta.crossover(mfi, ${s.obLevel + 20}), "MFI Overbought", "MFI crossed above overbought")
`
    case 'cci':
      return `//@version=5
indicator("${name}", "${name}", overlay=false)
src = input.source(close, "Source")
len = input.int(${L}, "CCI Length")
cci = ta.cci(src, len)
plot(cci, "CCI", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
hline(100, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(-100, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
hline(0, "Zero", color=color.new(color.gray, 0), linestyle=hline.style_dotted)
plotshape(ta.crossover(cci, -100), "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(ta.crossunder(cci, 100), "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
alertcondition(ta.crossover(cci, -100), "CCI Long", "CCI crossed above -100")
alertcondition(ta.crossunder(cci, 100), "CCI Short", "CCI crossed below 100")
`
    case 'macd-strategy':
      return `//@version=5
strategy("${name}", "${name}", overlay=false, initial_capital=10000)
[macdLine, signalLine, hist] = ta.macd(close, ${F}, ${SL}, ${SG})
longCond = ta.crossover(macdLine, signalLine)
shortCond = ta.crossunder(macdLine, signalLine)
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 + ${s.takeProfit} / 100))
strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 - ${s.takeProfit} / 100))
plot(macdLine, "MACD", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
plot(signalLine, "Signal", color=color.new(#${c2.slice(1)}, 0))
plot(hist, "Hist", style=plot.style_histogram, color=hist >= 0 ? color.new(color.green, 40) : color.new(color.red, 40))
hline(0, "Zero", color=color.new(color.gray, 0), linestyle=hline.style_dotted)
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
`
    case 'donchian-strategy':
      return `//@version=5
strategy("${name}", "${name}", overlay=true, initial_capital=10000)
len = input.int(${L}, "Channel Length")
upper = ta.highest(high, len)
lower = ta.lowest(low, len)
longCond = ta.crossover(close, upper[1])
shortCond = ta.crossunder(close, lower[1])
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 + ${s.takeProfit} / 100))
strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 - ${s.takeProfit} / 100))
plot(upper, "Upper", color=color.new(color.green, 30))
plot(lower, "Lower", color=color.new(color.red, 30))
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
alertcondition(longCond, "Breakout Long", "Price broke above Donchian upper channel")
alertcondition(shortCond, "Breakout Short", "Price broke below Donchian lower channel")
`
    case 'stoch-strategy':
      return `//@version=5
strategy("${name}", "${name}", overlay=false, initial_capital=10000)
len = input.int(${L}, "Stoch Length")
rawK = ta.stoch(close, high, low, len)
k = ta.sma(rawK, 3)
d = ta.sma(k, 3)
longCond = ta.crossover(k, d) and k < ${s.osLevel}
shortCond = ta.crossunder(k, d) and k > ${s.obLevel}
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 + ${s.takeProfit} / 100))
strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 - ${s.takeProfit} / 100))
plot(k, "%K", color=color.new(#${c1.slice(1)}, 0), linewidth=${s.lineWidth})
plot(d, "%D", color=color.new(#${c2.slice(1)}, 0))
hline(${s.obLevel}, "OB", color=color.new(color.red, 0), linestyle=hline.style_dashed)
hline(${s.osLevel}, "OS", color=color.new(color.green, 0), linestyle=hline.style_dashed)
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
`
    case 'superstrategy':
      return `//@version=5
strategy("${name}", "${name}", overlay=true, initial_capital=10000)
factor = input.float(${s.mult}, "Factor", step=0.1)
atrLen = input.int(${L}, "ATR Length")
[supertrend, direction] = ta.supertrend(factor, atrLen)
longCond = ta.crossover(direction * -1, 0)
shortCond = ta.crossunder(direction * -1, 0)
if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)
strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 + ${s.takeProfit} / 100))
strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + ${s.stopLoss} / 100), limit=strategy.position_avg_price * (1 - ${s.takeProfit} / 100))
plot(direction < 0 ? supertrend : na, "Up", color=color.new(color.green, 0), linewidth=${s.lineWidth}, style=plot.style_linebr)
plot(direction > 0 ? supertrend : na, "Down", color=color.new(color.red, 0), linewidth=${s.lineWidth}, style=plot.style_linebr)
plotshape(longCond, "Long", style=shape.labelup, location=location.belowbar, color=color.new(color.green, 0), size=size.small, text="Buy")
plotshape(shortCond, "Short", style=shape.labeldown, location=location.abovebar, color=color.new(color.red, 0), size=size.small, text="Sell")
alertcondition(longCond, "ST Buy", "Supertrend turned bullish")
alertcondition(shortCond, "ST Sell", "Supertrend turned bearish")
`
  }
}

export function VisualBuilder() {
  const lang = useApp((s) => s.lang)
  const addIndicator = useApp((s) => s.addIndicator)
  const setTab = useApp((s) => s.setTab)
  const [s, setS] = useState<BuilderState>(DEFAULTS)

  const code = useMemo(() => buildCode(s), [s])
  const set = <K extends keyof BuilderState>(key: K, value: BuilderState[K]) =>
    setS((prev) => ({ ...prev, [key]: value }))

  const pickKind = (k: BuilderKind) => {
    const kind = KINDS.find((x) => x.id === k)
    setS((prev) => ({
      ...prev,
      kind: k,
      name: k === 'ma' ? `${prev.maType} ${prev.length}` : kind ? (lang === 'fa' ? kind.fa : kind.en) : prev.name,
    }))
  }

  const onChart = () => {
    addIndicator(s.name, code)
    toast.success(lang === 'fa' ? 'روی چارت فعال شد' : 'Added to chart')
    setTab('chart')
  }

  const copyCode = () => {
    navigator.clipboard.writeText(code).then(() => toast.success(t('copied', lang)))
  }

  const showStrategyToggle = ['ma-cross', 'rsi'].includes(s.kind)
  const STRATEGY_KINDS: BuilderKind[] = ['ema-strategy', 'macd-strategy', 'donchian-strategy', 'stoch-strategy', 'superstrategy']
  const isStrategy = STRATEGY_KINDS.includes(s.kind) || (showStrategyToggle && s.asStrategy)

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden lg:flex-row">
      {/* controls */}
      <div className="flex flex-col gap-3 overflow-y-auto rounded-lg bg-card p-3 lg:w-96 lg:shrink-0">
        <p className="text-[11px] leading-5 text-muted-foreground">{t('builderIntro', lang)}</p>

        <div>
          <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">{t('indicatorType', lang)}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {KINDS.map((k) => (
              <button
                key={k.id}
                onClick={() => pickKind(k.id)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium transition-colors',
                  s.kind === k.id ? 'bg-primary text-white' : 'bg-secondary/60 text-muted-foreground hover:bg-secondary'
                )}
              >
                <span className="text-sm" aria-hidden>
                  {k.icon}
                </span>
                <span className="truncate">{lang === 'fa' ? k.fa : k.en}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <NumField label={t('length', lang)} value={s.length} min={1} max={400} onChange={(v) => set('length', v)} />
          {['ma-cross', 'macd', 'ema-strategy', 'ichimoku', 'macd-strategy'].includes(s.kind) && (
            <>
              <NumField label={t('fastLen', lang)} value={s.fastLen} min={1} max={200} onChange={(v) => set('fastLen', v)} />
              <NumField label={t('slowLen', lang)} value={s.slowLen} min={2} max={400} onChange={(v) => set('slowLen', v)} />
            </>
          )}
          {['macd', 'macd-strategy'].includes(s.kind) && (
            <NumField label={t('signalLen', lang)} value={s.signalLen} min={1} max={100} onChange={(v) => set('signalLen', v)} />
          )}
          {['bollinger', 'atr-bands', 'supertrend', 'vwap', 'keltner', 'superstrategy'].includes(s.kind) && (
            <NumField
              label={t('multiplier', lang)}
              value={s.mult}
              min={0.1}
              max={10}
              step={0.1}
              onChange={(v) => set('mult', v)}
            />
          )}
          {['ma', 'ma-cross', 'atr-bands', 'keltner'].includes(s.kind) && (
            <SelectField
              label={t('maType', lang)}
              value={s.maType}
              options={['EMA', 'SMA', 'WMA', 'HMA']}
              onChange={(v) => set('maType', v as BuilderState['maType'])}
            />
          )}
          {['rsi', 'stochastic', 'mfi', 'stoch-strategy'].includes(s.kind) && (
            <>
              <NumField label={t('overbought', lang)} value={s.obLevel} min={50} max={95} onChange={(v) => set('obLevel', v)} />
              <NumField label={t('oversold', lang)} value={s.osLevel} min={5} max={50} onChange={(v) => set('osLevel', v)} />
            </>
          )}
          {isStrategy && (
            <>
              <NumField label={t('stopLoss', lang)} value={s.stopLoss} min={0.5} max={50} step={0.5} onChange={(v) => set('stopLoss', v)} />
              <NumField label={t('takeProfit', lang)} value={s.takeProfit} min={0.5} max={100} step={0.5} onChange={(v) => set('takeProfit', v)} />
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <ColorField label={t('color1', lang)} value={s.color1} onChange={(v) => set('color1', v)} />
          <ColorField label={t('color2', lang)} value={s.color2} onChange={(v) => set('color2', v)} />
        </div>

        <NumField label={t('lineWidth', lang)} value={s.lineWidth} min={1} max={4} onChange={(v) => set('lineWidth', v)} />

        {['ma-cross', 'ma', 'supertrend', 'donchian'].includes(s.kind) && (
          <ToggleField label={t('showSignals', lang)} value={s.showSignals} onChange={(v) => set('showSignals', v)} />
        )}

        {showStrategyToggle && (
          <ToggleField label={t('makeStrategy', lang)} value={s.asStrategy} onChange={(v) => set('asStrategy', v)} />
        )}

        <div className="flex gap-2">
          <button
            onClick={onChart}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-green-600 py-2 text-xs font-semibold text-white hover:bg-green-600/90"
          >
            <Layers className="h-3.5 w-3.5" />
            {t('addToChart', lang)}
          </button>
          <button
            onClick={copyCode}
            className="flex items-center justify-center gap-1.5 rounded-md bg-secondary px-3 py-2 text-xs font-medium hover:bg-secondary/70"
          >
            <Copy className="h-3.5 w-3.5" />
            {t('copyCode', lang)}
          </button>
        </div>
        <p className="text-[10px] leading-4 text-muted-foreground">
          {lang === 'fa'
            ? 'کد تولیدشده کاملاً سازگار با TradingView است — کپی کنید و در ادیتور Pine آنجا paste کنید.'
            : 'The generated code is fully TradingView-compatible — copy and paste it into their Pine editor.'}
        </p>
      </div>

      {/* generated code preview */}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
          <Wand2 className="h-3.5 w-3.5 text-primary" />
          {t('generatedCode', lang)}
          <span className="ms-auto flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-[9px]">
            <Type className="h-3 w-3" />Pine v5
          </span>
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PineEditor value={code} readOnly minHeight="100%" />
        </div>
      </div>
    </div>
  )
}

function NumField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
}) {
  return (
    <label className="flex flex-col gap-1 rounded-md bg-secondary/60 px-2.5 py-2">
      <span className="truncate text-[11px] text-muted-foreground">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (!Number.isNaN(v)) onChange(Math.min(max, Math.max(min, v)))
        }}
        className="w-full bg-transparent text-xs tabular-nums outline-none"
        dir="ltr"
      />
    </label>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-md bg-secondary/60 px-2.5 py-2">
      <span className="truncate text-[11px] text-muted-foreground">{label}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-6 w-9 cursor-pointer rounded border-0 bg-transparent"
      />
    </label>
  )
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: string[]
  onChange: (v: string) => void
}) {
  return (
    <label className="flex flex-col gap-1 rounded-md bg-secondary/60 px-2.5 py-2">
      <span className="truncate text-[11px] text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent text-xs outline-none"
        dir="ltr"
      >
        {options.map((o) => (
          <option key={o} value={o} className="bg-card">
            {o}
          </option>
        ))}
      </select>
    </label>
  )
}

function ToggleField({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-md bg-secondary/60 px-2.5 py-2">
      <span className="truncate text-[11px]">{label}</span>
      <button
        onClick={() => onChange(!value)}
        className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', value ? 'bg-primary' : 'bg-muted-foreground/40')}
      >
        <span
          className={cn(
            'absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all',
            value ? 'start-[18px]' : 'start-0.5'
          )}
        />
      </button>
    </label>
  )
}

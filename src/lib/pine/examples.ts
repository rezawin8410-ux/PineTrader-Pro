// Built-in Pine Script template library — all verified against the engine subset.
// v2 gallery: base set + extras merged (40+ templates across 7 categories).
import { EXTRA_TEMPLATES } from './examples-extra'

export interface PineTemplate {
  id: string
  name: string
  nameFa: string
  category: 'trend' | 'oscillator' | 'volatility' | 'volume' | 'strategy' | 'mtf' | 'custom'
  kind: 'indicator' | 'strategy'
  description: string
  descriptionFa: string
  code: string
}

const BASE_TEMPLATES: PineTemplate[] = [
  {
    id: 'ema-rainbow',
    name: 'EMA Ribbon',
    nameFa: 'ریبون EMA',
    category: 'trend',
    kind: 'indicator',
    description: 'Three EMAs for trend following (9/21/55)',
    descriptionFa: 'سه میانگین متحرک نمایی برای دنبال کردن روند',
    code: `//@version=5
indicator("EMA Ribbon", "EMA Rib", overlay=true)

len1 = input.int(9, "Fast EMA")
len2 = input.int(21, "Mid EMA")
len3 = input.int(55, "Slow EMA")

ema1 = ta.ema(close, len1)
ema2 = ta.ema(close, len2)
ema3 = ta.ema(close, len3)

plot(ema1, "EMA Fast", color=color.aqua, linewidth=1)
plot(ema2, "EMA Mid", color=color.orange, linewidth=1)
plot(ema3, "EMA Slow", color=color.purple, linewidth=2)

bullish = ema1 > ema2 and ema2 > ema3
plotshape(bullish and not bullish[1], "Bull flip", style=shape.triangleup,
     location=location.belowbar, color=color.green, size=size.small, text="Bull")
plotshape(not bullish and bullish[1], "Bear flip", style=shape.triangledown,
     location=location.abovebar, color=color.red, size=size.small, text="Bear")
`,
  },
  {
    id: 'rsi-classic',
    name: 'RSI Classic',
    nameFa: 'RSI کلاسیک',
    category: 'oscillator',
    kind: 'indicator',
    description: 'Relative Strength Index with 30/70 levels',
    descriptionFa: 'شاخص قدرت نسبی با سطوح ۳۰ و ۷۰',
    code: `//@version=5
indicator("RSI Classic", "RSI", overlay=false)

len = input.int(14, "RSI Length", minval=1)
obLevel = input.int(70, "Overbought")
osLevel = input.int(30, "Oversold")

rsi = ta.rsi(close, len)
plot(rsi, "RSI", color=color.aqua, linewidth=2)
hline(obLevel, "OB", color=color.red, linestyle=hline.style_dashed)
hline(50, "Mid", color=color.gray, linestyle=hline.style_dotted)
hline(osLevel, "OS", color=color.green, linestyle=hline.style_dashed)

ob = rsi > obLevel
os = rsi < osLevel
bgcolor(ob ? color.new(color.red, 88) : os ? color.new(color.green, 88) : na)
plotshape(ta.crossunder(rsi, obLevel), "Exit OB", style=shape.circle,
     location=location.top, color=color.orange, size=size.tiny)
`,
  },
  {
    id: 'macd-signal',
    name: 'MACD Signal',
    nameFa: 'MACD سیگنال',
    category: 'oscillator',
    kind: 'indicator',
    description: 'MACD with signal line and histogram',
    descriptionFa: 'اندیکاتور MACD با خط سیگنال و هیستوگرام',
    code: `//@version=5
indicator("MACD Signal", "MACD", overlay=false)

fast = input.int(12, "Fast Length")
slow = input.int(26, "Slow Length")
sig = input.int(9, "Signal Length")

[macdLine, signalLine, hist] = ta.macd(close, fast, slow, sig)

plot(macdLine, "MACD", color=color.aqua, linewidth=2)
plot(signalLine, "Signal", color=color.orange, linewidth=2)
plot(hist, "Histogram", style=plot.style_histogram,
     color=hist >= 0 ? color.new(color.green, 40) : color.new(color.red, 40))
hline(0, "Zero", color=color.gray, linestyle=hline.style_dotted)

plotshape(ta.crossover(macdLine, signalLine), "Bull cross", style=shape.triangleup,
     location=location.bottom, color=color.green, size=size.small)
plotshape(ta.crossunder(macdLine, signalLine), "Bear cross", style=shape.triangledown,
     location=location.top, color=color.red, size=size.small)
alertcondition(ta.crossover(macdLine, signalLine), "MACD Bullish", "MACD crossed above signal")
alertcondition(ta.crossunder(macdLine, signalLine), "MACD Bearish", "MACD crossed below signal")
`,
  },
  {
    id: 'bollinger-bands',
    name: 'Bollinger Bands',
    nameFa: 'باند بولینگر',
    category: 'volatility',
    kind: 'indicator',
    description: 'Volatility bands with basis and fill',
    descriptionFa: 'باندهای نوسان با خط پایه و پرکردن فضای بین',
    code: `//@version=5
indicator("Bollinger Bands", "BB", overlay=true)

len = input.int(20, "Length", minval=1)
mult = input.float(2.0, "StdDev Multiplier", step=0.1)

basis = ta.sma(close, len)
dev = mult * ta.stdev(close, len)
upper = basis + dev
lower = basis - dev

pU = plot(upper, "Upper", color=color.aqua)
pL = plot(lower, "Lower", color=color.aqua)
fill(pU, pL, color=color.new(color.aqua, 94))
plot(basis, "Basis", color=color.orange, linewidth=1)
`,
  },
  {
    id: 'supertrend',
    name: 'Supertrend',
    nameFa: 'سوپرترند',
    category: 'trend',
    kind: 'indicator',
    description: 'ATR-based trailing stop trend indicator',
    descriptionFa: 'اندیکاتور روند با حد متحرک بر پایه ATR',
    code: `//@version=5
indicator("Supertrend", "ST", overlay=true)

factor = input.float(3.0, "Factor", step=0.1)
atrLen = input.int(10, "ATR Length", minval=1)

[supertrend, direction] = ta.supertrend(factor, atrLen)

plot(direction < 0 ? supertrend : na, "Up Trend", color=color.green, linewidth=2, style=plot.style_linebr)
plot(direction > 0 ? supertrend : na, "Down Trend", color=color.red, linewidth=2, style=plot.style_linebr)

buySignal = ta.crossover(direction * -1, 0)
sellSignal = ta.crossunder(direction * -1, 0)
plotshape(buySignal, "Buy", style=shape.labelup, location=location.belowbar,
     color=color.green, size=size.small, text="Buy")
plotshape(sellSignal, "Sell", style=shape.labeldown, location=location.abovebar,
     color=color.red, size=size.small, text="Sell")
alertcondition(buySignal, "ST Buy", "Supertrend turned bullish")
alertcondition(sellSignal, "ST Sell", "Supertrend turned bearish")
`,
  },
  {
    id: 'stochastic',
    name: 'Stochastic',
    nameFa: 'استوکاستیک',
    category: 'oscillator',
    kind: 'indicator',
    description: 'Stochastic oscillator with smoothed K line',
    descriptionFa: 'اسیلاتور استوکاستیک با خط K هموار شده',
    code: `//@version=5
indicator("Stochastic", "Stoch", overlay=false)

kLen = input.int(14, "%K Length")
smoothK = input.int(3, "%K Smoothing")
dLen = input.int(3, "%D Smoothing")

rawK = ta.stoch(close, high, low, kLen)
k = ta.sma(rawK, smoothK)
d = ta.sma(k, dLen)

plot(k, "%K", color=color.aqua, linewidth=2)
plot(d, "%D", color=color.orange)
hline(80, "OB", color=color.red, linestyle=hline.style_dashed)
hline(20, "OS", color=color.green, linestyle=hline.style_dashed)
`,
  },
  {
    id: 'atr-bands',
    name: 'ATR Bands',
    nameFa: 'باندهای ATR',
    category: 'volatility',
    kind: 'indicator',
    description: 'Keltner-style ATR channel around EMA',
    descriptionFa: 'کانال ATR در سبک کلتنر حول EMA',
    code: `//@version=5
indicator("ATR Bands", "ATR B", overlay=true)

len = input.int(21, "EMA Length")
atrLen = input.int(14, "ATR Length")
mult = input.float(2.0, "Multiplier", step=0.25)

basis = ta.ema(close, len)
atr = ta.atr(atrLen)
upper = basis + atr * mult
lower = basis - atr * mult

plot(basis, "Basis", color=color.orange, linewidth=2)
plot(upper, "Upper", color=color.aqua)
plot(lower, "Lower", color=color.aqua)
`,
  },
  {
    id: 'vwap-session',
    name: 'VWAP',
    nameFa: 'قیمت میانگین وزنی',
    category: 'volume',
    kind: 'indicator',
    description: 'Volume Weighted Average Price',
    descriptionFa: 'قیمت میانگین وزنی بر اساس حجم معاملات',
    code: `//@version=5
indicator("VWAP", overlay=true)

plot(ta.vwap, "VWAP", color=color.yellow, linewidth=2)
`,
  },
  {
    id: 'donchian-channel',
    name: 'Donchian Channel',
    nameFa: 'کانال دانچین',
    category: 'trend',
    kind: 'indicator',
    description: 'Highest-high / lowest-low price channel',
    descriptionFa: 'کانال بالاترین سقف و پایین‌ترین کف قیمت',
    code: `//@version=5
indicator("Donchian Channel", "DC", overlay=true)

len = input.int(20, "Channel Length")

hh = ta.highest(high, len)
ll = ta.lowest(low, len)
mid = (hh + ll) / 2

plot(hh, "Upper", color=color.green)
plot(ll, "Lower", color=color.red)
plot(mid, "Mid", color=color.gray, style=plot.style_circles)
`,
  },
  {
    id: 'ema-cross-strategy',
    name: 'EMA Cross Strategy',
    nameFa: 'استراتژی کراس EMA',
    category: 'strategy',
    kind: 'strategy',
    description: 'Long/short strategy on EMA 9/21 crossover with SL/TP',
    descriptionFa: 'استراتژی خرید و فروش بر اساس کراس EMA با حد ضرر و حد سود',
    code: `//@version=5
strategy("EMA Cross Strategy", "EMA X", overlay=true, initial_capital=10000)

fastLen = input.int(9, "Fast EMA")
slowLen = input.int(21, "Slow EMA")
slPct = input.float(2.0, "Stop Loss %", step=0.25)
tpPct = input.float(5.0, "Take Profit %", step=0.25)

fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)

longCond = ta.crossover(fast, slow)
shortCond = ta.crossunder(fast, slow)

if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)

strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price * (1 - slPct / 100), limit=strategy.position_avg_price * (1 + tpPct / 100))
strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price * (1 + slPct / 100), limit=strategy.position_avg_price * (1 - tpPct / 100))

plot(fast, "Fast", color=color.aqua, linewidth=1)
plot(slow, "Slow", color=color.orange, linewidth=1)
plotshape(longCond, "Long", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)
plotshape(shortCond, "Short", style=shape.triangledown, location=location.abovebar, color=color.red, size=size.small)
`,
  },
  {
    id: 'rsi-reversion-strategy',
    name: 'RSI Reversion Strategy',
    nameFa: 'استراتژی بازگشت RSI',
    category: 'strategy',
    kind: 'strategy',
    description: 'Buy oversold, exit at RSI 55 or stop loss',
    descriptionFa: 'خرید در اشباع فروش، خروج در RSI بالای ۵۵ یا حد ضرر',
    code: `//@version=5
strategy("RSI Reversion", "RSI Rev", overlay=false, initial_capital=10000)

rsiLen = input.int(14, "RSI Length")
osLevel = input.int(30, "Oversold Level")
slPct = input.float(3.0, "Stop Loss %", step=0.25)

rsi = ta.rsi(close, rsiLen)

if ta.crossunder(rsi, osLevel)
    strategy.entry("Long", strategy.long)

if rsi > 55
    strategy.close("Long")

strategy.exit("Stop", "Long", stop=strategy.position_avg_price * (1 - slPct / 100))

plot(rsi, "RSI", color=color.aqua, linewidth=2)
hline(70, "OB", color=color.red)
hline(30, "OS", color=color.green)
`,
  },
  {
    id: 'squeeze-momentum',
    name: 'Squeeze Momentum (simple)',
    nameFa: 'مومنتوم فشردگی (ساده)',
    category: 'custom',
    kind: 'indicator',
    description: 'BB inside KC = squeeze, momentum via linreg',
    descriptionFa: 'فشردگی بولینگر داخل کلتنر و مومنتوم با linreg',
    code: `//@version=5
indicator("Squeeze Momentum", "SQZ", overlay=false)

length = input.int(20, "BB Length")
mult = input.float(2.0, "BB Mult")
kcLen = input.int(20, "KC Length")
kcMult = input.float(1.5, "KC Mult")

basis = ta.sma(close, length)
dev = mult * ta.stdev(close, length)
upperBB = basis + dev
lowerBB = basis - dev

ma = ta.sma(close, kcLen)
rangeAvg = ta.sma(ta.tr, kcLen)
upperKC = ma + rangeAvg * kcMult
lowerKC = ma - rangeAvg * kcMult

squeezeOn = upperBB < upperKC and lowerBB > lowerKC
momentum = ta.linreg(close - ta.sma(close, kcLen * 2), kcLen, 0)

col = momentum > 0 ? (momentum > momentum[1] ? color.lime : color.green) : (momentum < momentum[1] ? color.red : color.maroon)
plot(momentum, "Momentum", style=plot.style_columns, color=col)
plotshape(squeezeOn, "Squeeze", style=shape.circle, location=location.top, color=color.yellow, size=size.tiny)
`,
  },
]

export const PINE_TEMPLATES: PineTemplate[] = [...BASE_TEMPLATES, ...EXTRA_TEMPLATES]

export const TEMPLATE_CATEGORIES = [
  { id: 'trend', label: 'Trend', labelFa: 'روند' },
  { id: 'oscillator', label: 'Oscillators', labelFa: 'اسیلاتورها' },
  { id: 'volatility', label: 'Volatility', labelFa: 'نوسان' },
  { id: 'volume', label: 'Volume', labelFa: 'حجم' },
  { id: 'strategy', label: 'Strategies', labelFa: 'استراتژی‌ها' },
  { id: 'mtf', label: 'Multi-TF', labelFa: 'چند تایم‌فریم' },
  { id: 'custom', label: 'Utilities', labelFa: 'ابزارها' },
] as const

export const STARTER_SCRIPT = `//@version=5
indicator("My Indicator", "MyInd", overlay=true)

// Inputs appear automatically in the params panel
len = input.int(20, "MA Length", minval=1)
src = input.source(close, "Source")

ma = ta.sma(src, len)

plot(ma, "MA", color=color.aqua, linewidth=2)

// Highlight bullish bars
bgcolor(close > ma ? color.new(color.green, 90) : na)
`

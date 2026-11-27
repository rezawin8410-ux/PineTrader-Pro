// Additional Pine Script templates (v2 gallery) — all verified against the engine subset.
import type { PineTemplate } from './examples'

export const EXTRA_TEMPLATES: PineTemplate[] = [
  {
    id: 'wpr-oscillator',
    name: 'Williams %R',
    nameFa: 'ویلیامز %R',
    category: 'oscillator',
    kind: 'indicator',
    description: 'Williams %R momentum oscillator with -80/-20 levels',
    descriptionFa: 'اسیلاتور مومنتوم ویلیامز با سطوح -۸۰ و -۲۰',
    code: `//@version=5
indicator("Williams %R", "W%R", overlay=false)

len = input.int(14, "Length", minval=1)

w = ta.wpr(len)
plot(w, "%R", color=color.aqua, linewidth=2)
hline(-20, "Overbought", color=color.red, linestyle=hline.style_dashed)
hline(-80, "Oversold", color=color.green, linestyle=hline.style_dashed)

bgcolor(w > -20 ? color.new(color.red, 90) : w < -80 ? color.new(color.green, 90) : na)
alertcondition(ta.crossover(w, -80), "W%R Leave OS", "Williams %R left oversold")
alertcondition(ta.crossunder(w, -20), "W%R Leave OB", "Williams %R left overbought")
`,
  },
  {
    id: 'cci-oscillator',
    name: 'CCI Channel',
    nameFa: 'CCI کانال کالایی',
    category: 'oscillator',
    kind: 'indicator',
    description: 'Commodity Channel Index with zero-line cross signals',
    descriptionFa: 'شاخص کانال کالایی با سیگنال عبور از خط صفر',
    code: `//@version=5
indicator("CCI", "CCI", overlay=false)

len = input.int(20, "Length", minval=1)

c = ta.cci(close, len)
plot(c, "CCI", color=c > 0 ? color.green : color.red, linewidth=2)
hline(100, "Upper", color=color.gray, linestyle=hline.style_dotted)
hline(0, "Zero", color=color.gray, linestyle=hline.style_dotted)
hline(-100, "Lower", color=color.gray, linestyle=hline.style_dotted)

alertcondition(ta.crossover(c, 0), "CCI Bull", "CCI crossed above zero")
alertcondition(ta.crossunder(c, 0), "CCI Bear", "CCI crossed below zero")
`,
  },
  {
    id: 'mfi-flow',
    name: 'Money Flow Index',
    nameFa: 'شاخص جریان پول',
    category: 'volume',
    kind: 'indicator',
    description: 'Volume-weighted RSI with 20/80 levels',
    descriptionFa: 'RSI وزنی با حجم معاملات و سطوح ۲۰ و ۸۰',
    code: `//@version=5
indicator("MFI", "MFI", overlay=false)

len = input.int(14, "Length", minval=1)

m = ta.mfi(hlc3, len)
plot(m, "MFI", color=color.purple, linewidth=2)
hline(80, "OB", color=color.red, linestyle=hline.style_dashed)
hline(20, "OS", color=color.green, linestyle=hline.style_dashed)

alertcondition(ta.crossunder(m, 80), "MFI OB", "MFI left overbought zone")
alertcondition(ta.crossover(m, 20), "MFI OS", "MFI left oversold zone")
`,
  },
  {
    id: 'roc-momentum',
    name: 'Rate of Change',
    nameFa: 'نرخ تغییر',
    category: 'oscillator',
    kind: 'indicator',
    description: 'Price rate of change with colored histogram',
    descriptionFa: 'نرخ تغییر قیمت با هیستوگرام رنگی',
    code: `//@version=5
indicator("ROC", "ROC", overlay=false)

len = input.int(10, "Length", minval=1)

rc = ta.roc(close, len)
plot(rc, "ROC", style=plot.style_columns, color=rc >= 0 ? color.green : color.red)
hline(0, "Zero", color=color.gray)
alertcondition(ta.crossover(rc, 0), "ROC Up", "Momentum turned positive")
alertcondition(ta.crossunder(rc, 0), "ROC Down", "Momentum turned negative")
`,
  },
  {
    id: 'adx-dmi',
    name: 'ADX / DMI',
    nameFa: 'ADX و DMI',
    category: 'trend',
    kind: 'indicator',
    description: 'Directional Movement with trend strength filter',
    descriptionFa: 'حرکت جهتی با فیلتر قدرت روند',
    code: `//@version=5
indicator("ADX DMI", "DMI", overlay=false)

diLen = input.int(14, "DI Length")
adxLen = input.int(14, "ADX Smoothing")
adxMin = input.int(20, "Strong trend above")

[diP, diM, adx] = ta.dmi(diLen, adxLen)
plot(diP, "+DI", color=color.green)
plot(diM, "-DI", color=color.red)
plot(adx, "ADX", color=color.aqua, linewidth=2)
hline(adxMin, "ADX Filter", color=color.gray, linestyle=hline.style_dotted)

strong = adx > adxMin
bullish = diP > diM and strong
bearish = diM > diP and strong
bgcolor(bullish ? color.new(color.green, 88) : bearish ? color.new(color.red, 88) : na)
alertcondition(ta.crossover(diP, diM) and strong, "DMI Bull", "+DI crossed above -DI in a strong trend")
alertcondition(ta.crossunder(diP, diM) and strong, "DMI Bear", "-DI crossed above +DI in a strong trend")
`,
  },
  {
    id: 'psar',
    name: 'Parabolic SAR',
    nameFa: 'پارابولیک SAR',
    category: 'trend',
    kind: 'indicator',
    description: 'Trailing stop-and-reverse dots with flip alerts',
    descriptionFa: 'نقاط حد متحرک با هشدار برگشت روند',
    code: `//@version=5
indicator("Parabolic SAR", "PSAR", overlay=true)

start = input.float(0.02, "Start", step=0.01)
inc = input.float(0.02, "Increment", step=0.01)
maxAf = input.float(0.2, "Max", step=0.01)

sr = ta.sar(start, inc, maxAf)
plot(sr, "SAR", style=plot.style_circles, color=close > sr ? color.green : color.red)

flipUp = close > sr and close[1] < sr[1]
flipDn = close < sr and close[1] > sr[1]
plotshape(flipUp, "Bull flip", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)
plotshape(flipDn, "Bear flip", style=shape.triangledown, location=location.abovebar, color=color.red, size=size.small)
alertcondition(flipUp, "SAR Bull", "SAR flipped bullish")
alertcondition(flipDn, "SAR Bear", "SAR flipped bearish")
`,
  },
  {
    id: 'keltner-channel',
    name: 'Keltner Channel',
    nameFa: 'کانال کلتنر',
    category: 'volatility',
    kind: 'indicator',
    description: 'ATR channel around EMA with filled band',
    descriptionFa: 'کانال ATR حول EMA با پر کردن فضا',
    code: `//@version=5
indicator("Keltner Channel", "KC", overlay=true)

len = input.int(20, "EMA Length")
mult = input.float(2.0, "ATR Multiplier", step=0.25)

[u, m, l] = ta.kc(close, len, mult)
pU = plot(u, "Upper", color=color.orange)
pL = plot(l, "Lower", color=color.orange)
fill(pU, pL, color=color.new(color.orange, 92))
plot(m, "Basis", color=color.gray, linewidth=1)

breakUp = close > u and close[1] <= u[1]
breakDn = close < l and close[1] >= l[1]
plotshape(breakUp, "KC Break Up", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)
plotshape(breakDn, "KC Break Down", style=shape.triangledown, location=location.abovebar, color=color.red, size=size.small)
`,
  },
  {
    id: 'ichimoku-lite',
    name: 'Ichimoku (simplified)',
    nameFa: 'ایچی‌موکو (ساده)',
    category: 'trend',
    kind: 'indicator',
    description: 'Tenkan/Kijun/Senkou cloud without displacement',
    descriptionFa: 'تنکان/کیجون/ابر سنکو بدون جابه‌جایی',
    code: `//@version=5
indicator("Ichimoku Lite", "Ichi", overlay=true)

convLen = input.int(9, "Tenkan")
baseLen = input.int(26, "Kijun")
spanLen = input.int(52, "Senkou B")

conv = (ta.highest(high, convLen) + ta.lowest(low, convLen)) / 2
base = (ta.highest(high, baseLen) + ta.lowest(low, baseLen)) / 2
spanA = (conv + base) / 2
spanB = (ta.highest(high, spanLen) + ta.lowest(low, spanLen)) / 2

plot(conv, "Tenkan", color=color.aqua)
plot(base, "Kijun", color=color.red)
pA = plot(spanA, "Span A", color=color.green)
pB = plot(spanB, "Span B", color=color.purple)
fill(pA, pB, color=spanA > spanB ? color.new(color.green, 85) : color.new(color.red, 85))

bull = close > math.max(spanA, spanB) and conv > base
plotshape(bull and not bull[1], "Cloud Bull", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.tiny)
`,
  },
  {
    id: 'pivot-points',
    name: 'Daily Pivot Points',
    nameFa: 'پیوت‌های روزانه',
    category: 'custom',
    kind: 'indicator',
    description: 'Classic P/S/R pivots from the previous daily candle (MTF)',
    descriptionFa: 'پیوت‌های کلاسیک از کندل روزانه قبل (چند تایم‌فریمی)',
    code: `//@version=5
indicator("Daily Pivots", "PP", overlay=true)

prevH = request.security(syminfo.tickerid, "D", high[1])
prevL = request.security(syminfo.tickerid, "D", low[1])
prevC = request.security(syminfo.tickerid, "D", close[1])

pp = (prevH + prevL + prevC) / 3
r1 = 2 * pp - prevL
s1 = 2 * pp - prevH

plot(pp, "PP", color=color.yellow, linewidth=2)
plot(r1, "R1", color=color.red)
plot(s1, "S1", color=color.green)
`,
  },
  {
    id: 'zigzag-pivots',
    name: 'ZigZag Pivots',
    nameFa: 'پیوت‌های زیگزاگ',
    category: 'custom',
    kind: 'indicator',
    description: 'Swing highs/lows with confirmation delay and labels',
    descriptionFa: 'سقف‌ها و کف‌های چرخشی با تایید و برچسب',
    code: `//@version=5
indicator("ZigZag Pivots", "ZZ", overlay=true)

left = input.int(5, "Left bars")
right = input.int(5, "Right bars")

ph = ta.pivothigh(high, left, right)
pl = ta.pivotlow(low, left, right)

plot(ph, "Swing High", color=color.red, style=plot.style_linebr, linewidth=1)
plot(pl, "Swing Low", color=color.green, style=plot.style_linebr, linewidth=1)
plotshape(ph, "High label", style=shape.labeldown, location=location.abovebar, color=color.red, size=size.tiny, text="H")
plotshape(pl, "Low label", style=shape.labelup, location=location.belowbar, color=color.green, size=size.tiny, text="L")
`,
  },
  {
    id: 'ema200-filter',
    name: 'EMA 200 Trend Filter',
    nameFa: 'فیلتر روند EMA200',
    category: 'trend',
    kind: 'indicator',
    description: 'The classic macro trend filter with background and alerts',
    descriptionFa: 'فیلتر کلاسیک روند کلان با پس‌زمینه و هشدار',
    code: `//@version=5
indicator("EMA 200 Filter", "EMA200", overlay=true)

len = input.int(200, "Length", minval=10)

ma = ta.ema(close, len)
plot(ma, "EMA", color=close > ma ? color.green : color.red, linewidth=2)
bgcolor(close > ma ? color.new(color.green, 92) : color.new(color.red, 92))

above = close > ma
alertcondition(ta.crossover(close, ma), "Above EMA200", "Price crossed above EMA200")
alertcondition(ta.crossunder(close, ma), "Below EMA200", "Price crossed below EMA200")
`,
  },
  {
    id: 'vwap-bands',
    name: 'VWAP Bands',
    nameFa: 'باندهای VWAP',
    category: 'volume',
    kind: 'indicator',
    description: 'VWAP with ATR-based upper and lower bands',
    descriptionFa: 'VWAP با باندهای بالا و پایین بر اساس ATR',
    code: `//@version=5
indicator("VWAP Bands", "VWAP B", overlay=true)

mult = input.float(2.0, "ATR Multiplier", step=0.25)

v = ta.vwap
a = ta.atr(14)
plot(v, "VWAP", color=color.yellow, linewidth=2)
plot(v + a * mult, "Upper", color=color.gray)
plot(v - a * mult, "Lower", color=color.gray)

alertcondition(ta.crossover(close, v), "VWAP Up", "Price crossed above VWAP")
alertcondition(ta.crossunder(close, v), "VWAP Down", "Price crossed below VWAP")
`,
  },
  {
    id: 'obv-sma',
    name: 'OBV + Signal Line',
    nameFa: 'OBV و خط سیگنال',
    category: 'volume',
    kind: 'indicator',
    description: 'On Balance Volume against its moving average',
    descriptionFa: 'حجم متوازن نسبت به میانگین متحرک آن',
    code: `//@version=5
indicator("OBV Signal", "OBV", overlay=false)

len = input.int(20, "Signal Length")

o = ta.obv
sig = ta.sma(o, len)
plot(o, "OBV", color=color.aqua, linewidth=2)
plot(sig, "Signal", color=color.orange)

alertcondition(ta.crossover(o, sig), "OBV Bull", "OBV crossed above its signal line")
alertcondition(ta.crossunder(o, sig), "OBV Bear", "OBV crossed below its signal line")
`,
  },
  {
    id: 'volume-spike',
    name: 'Volume Spike',
    nameFa: 'انفجار حجم',
    category: 'volume',
    kind: 'indicator',
    description: 'Detects abnormal volume with a colored histogram',
    descriptionFa: 'تشخیص حجم غیرعادی با هیستوگرام رنگی',
    code: `//@version=5
indicator("Volume Spike", "V-Spike", overlay=false)

len = input.int(20, "Average Length")
mult = input.float(2.0, "Spike Multiplier", step=0.25)

avgVol = ta.sma(volume, len)
spike = volume > avgVol * mult
plot(volume, "Volume", style=plot.style_columns, color=spike ? color.yellow : color.new(color.aqua, 40))
plot(avgVol * mult, "Spike level", color=color.red)
plot(avgVol, "Average", color=color.gray)
alertcondition(spike and not spike[1], "Volume Spike", "Volume exceeded the spike threshold")
`,
  },
  {
    id: 'stoch-rsi',
    name: 'Stochastic RSI',
    nameFa: 'استوکاستیک RSI',
    category: 'oscillator',
    kind: 'indicator',
    description: 'Stochastic applied to RSI with K/D lines',
    descriptionFa: 'استوکاستیک روی RSI با خطوط K و D',
    code: `//@version=5
indicator("Stochastic RSI", "StochRSI", overlay=false)

rsiLen = input.int(14, "RSI Length")
stochLen = input.int(14, "Stoch Length")
kSmooth = input.int(3, "K Smoothing")
dSmooth = input.int(3, "D Smoothing")

rsi = ta.rsi(close, rsiLen)
raw = ta.stoch(rsi, rsi, rsi, stochLen)
k = ta.sma(raw, kSmooth)
d = ta.sma(k, dSmooth)

plot(k, "K", color=color.aqua, linewidth=2)
plot(d, "D", color=color.orange)
hline(80, "OB", color=color.red, linestyle=hline.style_dashed)
hline(20, "OS", color=color.green, linestyle=hline.style_dashed)

alertcondition(ta.crossover(k, d) and k < 20, "StochRSI Bull", "K crossed above D in oversold zone")
alertcondition(ta.crossunder(k, d) and k > 80, "StochRSI Bear", "K crossed below D in overbought zone")
`,
  },
  {
    id: 'donchian-breakout-strategy',
    name: 'Donchian Breakout Strategy',
    nameFa: 'استراتژی شکست دانچین',
    category: 'strategy',
    kind: 'strategy',
    description: 'Turtle-style channel breakout with ATR stop',
    descriptionFa: 'شکست کانال به سبک لاک‌پشت‌ها با حد ضرر ATR',
    code: `//@version=5
strategy("Donchian Breakout", "Turtle", overlay=true, initial_capital=10000)

len = input.int(20, "Channel Length")
atrLen = input.int(14, "ATR Length")
atrMult = input.float(2.5, "Stop ATR Multiplier", step=0.25)

upper = ta.highest(high, len)[1]
lower = ta.lowest(low, len)[1]
atr = ta.atr(atrLen)

longCond = close > upper
shortCond = close < lower

if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)

strategy.exit("L-Stop", "Long", stop=strategy.position_avg_price - atr * atrMult)
strategy.exit("S-Stop", "Short", stop=strategy.position_avg_price + atr * atrMult)

plot(upper, "Upper", color=color.green)
plot(lower, "Lower", color=color.red)
`,
  },
  {
    id: 'supertrend-strategy',
    name: 'Supertrend Strategy',
    nameFa: 'استراتژی سوپرترند',
    category: 'strategy',
    kind: 'strategy',
    description: 'Long/short on Supertrend direction flips with stop/limit',
    descriptionFa: 'خرید و فروش بر اساس تغییر جهت سوپرترند با حد ضرر و سود',
    code: `//@version=5
strategy("Supertrend Strategy", "ST-Strat", overlay=true, initial_capital=10000)

factor = input.float(3.0, "Factor", step=0.1)
atrLen = input.int(10, "ATR Length")
slPct = input.float(3.0, "Stop Loss %", step=0.25)
tpPct = input.float(6.0, "Take Profit %", step=0.25)

[st, dir] = ta.supertrend(factor, atrLen)

if dir < 0
    strategy.entry("Long", strategy.long)
if dir > 0
    strategy.entry("Short", strategy.short)

strategy.exit("L-X", "Long", stop=strategy.position_avg_price * (1 - slPct / 100), limit=strategy.position_avg_price * (1 + tpPct / 100))
strategy.exit("S-X", "Short", stop=strategy.position_avg_price * (1 + slPct / 100), limit=strategy.position_avg_price * (1 - tpPct / 100))

plot(dir < 0 ? st : na, "Up", color=color.green, linewidth=2, style=plot.style_linebr)
plot(dir > 0 ? st : na, "Down", color=color.red, linewidth=2, style=plot.style_linebr)
`,
  },
  {
    id: 'triple-ema-strategy',
    name: 'Triple EMA Strategy',
    nameFa: 'استراتژی سه EMA',
    category: 'strategy',
    kind: 'strategy',
    description: 'Long when fast > mid > slow, exit on fast/mid cross',
    descriptionFa: 'خرید وقتی سریع بالاتر از میانی و میانی بالاتر از کند؛ خروج با کراس',
    code: `//@version=5
strategy("Triple EMA", "3EMA", overlay=true, initial_capital=10000)

fastLen = input.int(8, "Fast EMA")
midLen = input.int(14, "Mid EMA")
slowLen = input.int(40, "Slow EMA")
slPct = input.float(2.5, "Stop Loss %", step=0.25)

fast = ta.ema(close, fastLen)
mid = ta.ema(close, midLen)
slow = ta.ema(close, slowLen)

aligned = fast > mid and mid > slow
broken = fast < mid

if aligned and not aligned[1]
    strategy.entry("Long", strategy.long)
if broken
    strategy.close("Long")

strategy.exit("L-Stop", "Long", stop=strategy.position_avg_price * (1 - slPct / 100))

plot(fast, "Fast", color=color.aqua)
plot(mid, "Mid", color=color.orange)
plot(slow, "Slow", color=color.purple, linewidth=2)
plotshape(aligned and not aligned[1], "Entry", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)
`,
  },
  {
    id: 'bb-reversion-strategy',
    name: 'Bollinger Reversion Strategy',
    nameFa: 'استراتژی بازگشت بولینگر',
    category: 'strategy',
    kind: 'strategy',
    description: 'Buy below the lower band, exit at the middle band',
    descriptionFa: 'خرید زیر باند پایین بولینگر، خروج روی باند میانی',
    code: `//@version=5
strategy("BB Reversion", "BB-Rev", overlay=true, initial_capital=10000)

len = input.int(20, "BB Length")
mult = input.float(2.0, "BB Mult", step=0.1)
slPct = input.float(4.0, "Stop Loss %", step=0.25)

[mid, up, lo] = ta.bb(close, len, mult)

if close < lo
    strategy.entry("Long", strategy.long)
if close >= mid
    strategy.close("Long")

strategy.exit("L-Stop", "Long", stop=strategy.position_avg_price * (1 - slPct / 100))

pU = plot(up, "Upper", color=color.aqua)
pL = plot(lo, "Lower", color=color.aqua)
fill(pU, pL, color=color.new(color.aqua, 92))
plot(mid, "Basis", color=color.orange)
`,
  },
  {
    id: 'sar-strategy',
    name: 'Parabolic SAR Strategy',
    nameFa: 'استراتژی پارابولیک SAR',
    category: 'strategy',
    kind: 'strategy',
    description: 'Always-in-market strategy on SAR flips',
    descriptionFa: 'استراتژی همیشه در بازار با برگشت‌های SAR',
    code: `//@version=5
strategy("SAR Strategy", "SAR-S", overlay=true, initial_capital=10000)

step = input.float(0.02, "Step", step=0.005)
maxAf = input.float(0.2, "Max", step=0.01)

sr = ta.sar(step, step, maxAf)

flipUp = close > sr and close[1] < sr[1]
flipDn = close < sr and close[1] > sr[1]

if flipUp
    strategy.entry("Long", strategy.long)
if flipDn
    strategy.entry("Short", strategy.short)

plot(sr, "SAR", style=plot.style_circles, color=strategy.position_size > 0 ? color.green : color.red)
`,
  },
  {
    id: 'adx-trend-strategy',
    name: 'ADX Trend Strategy',
    nameFa: 'استراتژی روند ADX',
    category: 'strategy',
    kind: 'strategy',
    description: 'DI cross entries filtered by ADX trend strength',
    descriptionFa: 'ورود با کراس DI و فیلتر قدرت ADX',
    code: `//@version=5
strategy("ADX Trend", "ADX-S", overlay=true, initial_capital=10000)

diLen = input.int(14, "DI Length")
adxLen = input.int(14, "ADX Smoothing")
adxMin = input.int(22, "ADX Filter")
slPct = input.float(3.0, "Stop Loss %", step=0.25)

[diP, diM, adx] = ta.dmi(diLen, adxLen)

strong = adx > adxMin
bull = ta.crossover(diP, diM) and strong
bear = ta.crossunder(diP, diM)

if bull
    strategy.entry("Long", strategy.long)
if bear
    strategy.close("Long")

strategy.exit("L-Stop", "Long", stop=strategy.position_avg_price * (1 - slPct / 100))

plotshape(bull, "Bull", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)
plotshape(bear, "Bear", style=shape.triangledown, location=location.abovebar, color=color.red, size=size.small)
`,
  },
  {
    id: 'mtf-trend-ribbon',
    name: 'MTF Trend Ribbon',
    nameFa: 'ریبون روند چند تایم‌فریمی',
    category: 'mtf',
    kind: 'indicator',
    description: 'Higher-timeframe EMA + Supertrend direction on the current chart',
    descriptionFa: 'EMA و سوپرترند تایم‌فریم بالاتر روی چارت فعلی',
    code: `//@version=5
indicator("MTF Trend Ribbon", "MTF-T", overlay=true)

tf = input.string("4h", "Higher timeframe", options=["1h", "4h", "1d", "1w"])
len = input.int(20, "HTF EMA Length")

hEma = request.security(syminfo.tickerid, tf, ta.ema(close, len))
[hSt, hDir] = request.security(syminfo.tickerid, tf, ta.supertrend(3.0, 10))

bullish = close > hEma and hDir < 0
bearish = close < hEma and hDir > 0

plot(hEma, "HTF EMA", color=bullish ? color.green : bearish ? color.red : color.gray, linewidth=2)
bgcolor(bullish ? color.new(color.green, 90) : bearish ? color.new(color.red, 90) : na)

flipBull = bullish and not bullish[1]
flipBear = bearish and not bearish[1]
plotshape(flipBull, "Bull", style=shape.labelup, location=location.belowbar, color=color.green, size=size.small, text="MTF+")
plotshape(flipBear, "Bear", style=shape.labeldown, location=location.abovebar, color=color.red, size=size.small, text="MTF-")
alertcondition(flipBull, "MTF Bull", "Higher timeframe turned bullish")
alertcondition(flipBear, "MTF Bear", "Higher timeframe turned bearish")
`,
  },
  {
    id: 'mtf-rsi',
    name: 'MTF RSI Dashboard',
    nameFa: 'RSI چند تایم‌فریمی',
    category: 'mtf',
    kind: 'indicator',
    description: 'Daily RSI mapped onto the current chart with zones',
    descriptionFa: 'RSI روزانه روی چارت فعلی با نواحی اشباع',
    code: `//@version=5
indicator("MTF RSI", "MTF-RSI", overlay=false)

tf = input.string("1d", "Higher timeframe", options=["4h", "1d", "1w"])
len = input.int(14, "RSI Length")

dRsi = request.security(syminfo.tickerid, tf, ta.rsi(close, len))

plot(dRsi, "HTF RSI", color=dRsi > 70 ? color.red : dRsi < 30 ? color.green : color.aqua, linewidth=2)
hline(70, "OB", color=color.red, linestyle=hline.style_dashed)
hline(50, "Mid", color=color.gray, linestyle=hline.style_dotted)
hline(30, "OS", color=color.green, linestyle=hline.style_dashed)

alertcondition(ta.crossunder(dRsi, 70), "MTF RSI OB exit", "Higher timeframe RSI left overbought")
alertcondition(ta.crossover(dRsi, 30), "MTF RSI OS exit", "Higher timeframe RSI left oversold")
`,
  },
  {
    id: 'mtf-supertrend',
    name: 'MTF Supertrend Filter',
    nameFa: 'فیلتر سوپرترند تایم بالاتر',
    category: 'mtf',
    kind: 'indicator',
    description: 'Daily Supertrend direction as an entry filter',
    descriptionFa: 'جهت سوپرترند روزانه به‌عنوان فیلتر ورود',
    code: `//@version=5
indicator("MTF Supertrend", "MTF-ST", overlay=true)

tf = input.string("1d", "Higher timeframe", options=["4h", "1d", "1w"])
factor = input.float(3.0, "Factor", step=0.1)
atrLen = input.int(10, "ATR Length")

[hSt, hDir] = request.security(syminfo.tickerid, tf, ta.supertrend(factor, atrLen))

plot(hSt, "HTF ST", color=hDir < 0 ? color.green : color.red, linewidth=2)
bull = hDir < 0 and hDir[1] > 0
bear = hDir > 0 and hDir[1] < 0
plotshape(bull, "ST Bull", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.normal)
plotshape(bear, "ST Bear", style=shape.triangledown, location=location.abovebar, color=color.red, size=size.normal)
alertcondition(bull, "MTF ST Bull", "Daily Supertrend turned bullish")
alertcondition(bear, "MTF ST Bear", "Daily Supertrend turned bearish")
`,
  },
  {
    id: 'fractal-labels',
    name: 'Fractal Labels',
    nameFa: 'برچسب فراکتال',
    category: 'custom',
    kind: 'indicator',
    description: 'Bill Williams fractals as chart markers',
    descriptionFa: 'فراکتال‌های بیل ویلیامز به‌صورت علامت روی چارت',
    code: `//@version=5
indicator("Fractals", "Fract", overlay=true)

upFractal = ta.pivothigh(high, 2, 2)
downFractal = ta.pivotlow(low, 2, 2)

plotshape(upFractal, "Up Fractal", style=shape.triangledown, location=location.abovebar, color=color.red, size=size.tiny)
plotshape(downFractal, "Down Fractal", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.tiny)
`,
  },
  {
    id: 'atr-trailing-stop',
    name: 'ATR Trailing Stop',
    nameFa: 'حد متحرک ATR',
    category: 'volatility',
    kind: 'indicator',
    description: 'Chandelier-style trailing stop with trend flips',
    descriptionFa: 'حد متحرک به سبک شاندلیه با تغییر جهت روند',
    code: `//@version=5
indicator("ATR Trailing Stop", "ATS", overlay=true)

len = input.int(22, "Lookback")
mult = input.float(3.0, "ATR Multiplier", step=0.25)

atr = ta.atr(len)
hh = ta.highest(high, len)
ll = ta.lowest(low, len)

upStop = hh - atr * mult
dnStop = ll + atr * mult

var dir = 1
if close < dnStop and dir == 1
    dir := -1
if close > upStop and dir == -1
    dir := 1

plot(dir == 1 ? upStop : na, "Long stop", color=color.green, style=plot.style_linebr, linewidth=2)
plot(dir == -1 ? dnStop : na, "Short stop", color=color.red, style=plot.style_linebr, linewidth=2)

flipUp = dir == 1 and dir[1] == -1
flipDn = dir == -1 and dir[1] == 1
plotshape(flipUp, "Bull flip", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)
plotshape(flipDn, "Bear flip", style=shape.triangledown, location=location.abovebar, color=color.red, size=size.small)
alertcondition(flipUp, "ATS Bull", "ATR stop flipped bullish")
alertcondition(flipDn, "ATS Bear", "ATR stop flipped bearish")
`,
  },
  {
    id: 'ema-distance-scan',
    name: 'EMA Distance Scanner',
    nameFa: 'اسکنر فاصله از EMA',
    category: 'custom',
    kind: 'indicator',
    description: '% distance from EMA50 — great for the market screener',
    descriptionFa: 'درصد فاصله از EMA۵۰ — مناسب برای اسکرینر بازار',
    code: `//@version=5
indicator("EMA Distance", "Dist", overlay=false)

len = input.int(50, "EMA Length")

ma = ta.ema(close, len)
dist = (close - ma) / ma * 100

plot(dist, "Distance %", style=plot.style_columns, color=dist >= 0 ? color.green : color.red)
hline(0, "Zero", color=color.gray)

alertcondition(ta.crossover(dist, 0), "Above EMA", "Price moved above EMA50")
alertcondition(ta.crossunder(dist, 0), "Below EMA", "Price moved below EMA50")
`,
  },
  {
    id: 'multi-signal-panel',
    name: 'Multi-Signal Score',
    nameFa: 'امتیاز چند سیگنالی',
    category: 'custom',
    kind: 'indicator',
    description: '0-4 bullish score from MA, RSI, MACD and VWAP — screener ready',
    descriptionFa: 'امتیاز صفر تا چهار از MA، RSI، MACD و VWAP — مناسب اسکرینر',
    code: `//@version=5
indicator("Multi Signal", "Score", overlay=false)

ema1 = ta.ema(close, 9)
ema2 = ta.ema(close, 21)
rsi = ta.rsi(close, 14)
[macdLine, signalLine, hist] = ta.macd(close, 12, 26, 9)
v = ta.vwap

s1 = ema1 > ema2 ? 1 : 0
s2 = rsi > 50 ? 1 : 0
s3 = hist > 0 ? 1 : 0
s4 = close > v ? 1 : 0
score = s1 + s2 + s3 + s4

plot(score, "Score", style=plot.style_columns, color=score >= 3 ? color.green : score >= 2 ? color.yellow : color.red)
hline(2, "Neutral", color=color.gray, linestyle=hline.style_dotted)

bull = score >= 3 and score[1] < 3
bear = score <= 1 and score[1] > 1
plotshape(bull, "Strong Bull", style=shape.triangleup, location=location.bottom, color=color.green, size=size.small)
plotshape(bear, "Strong Bear", style=shape.triangledown, location=location.top, color=color.red, size=size.small)
alertcondition(bull, "Score Bull", "Multi-signal score turned strongly bullish")
alertcondition(bear, "Score Bear", "Multi-signal score turned strongly bearish")
`,
  },
  {
    id: 'vwap-cross-strategy',
    name: 'VWAP Cross Strategy',
    nameFa: 'استراتژی کراس VWAP',
    category: 'strategy',
    kind: 'strategy',
    description: 'Long above VWAP, exit below, with stop-loss bracket',
    descriptionFa: 'خرید بالای VWAP و خروج زیر آن با حد ضرر',
    code: `//@version=5
strategy("VWAP Cross", "VWAP-S", overlay=true, initial_capital=10000)

slPct = input.float(2.5, "Stop Loss %", step=0.25)

v = ta.vwap

if ta.crossover(close, v)
    strategy.entry("Long", strategy.long)
if ta.crossunder(close, v)
    strategy.close("Long")

strategy.exit("L-Stop", "Long", stop=strategy.position_avg_price * (1 - slPct / 100))

plot(v, "VWAP", color=color.yellow, linewidth=2)
plotshape(ta.crossover(close, v), "Entry", style=shape.triangleup, location=location.belowbar, color=color.green, size=size.small)
`,
  },
  {
    id: 'golden-cross-alert',
    name: 'Golden Cross Alert',
    nameFa: 'هشدار کراس طلایی',
    category: 'trend',
    kind: 'indicator',
    description: 'SMA 50/200 golden & death cross with trend background',
    descriptionFa: 'کراس طلایی و مرگ SMA با پس‌زمینه روند بلندمدت',
    code: `//@version=5
indicator("Golden Cross", "GC", overlay=true)

fastLen = input.int(50, "Fast SMA")
slowLen = input.int(200, "Slow SMA")

fast = ta.sma(close, fastLen)
slow = ta.sma(close, slowLen)

plot(fast, "SMA Fast", color=color.orange, linewidth=1)
plot(slow, "SMA Slow", color=color.purple, linewidth=2)

golden = ta.crossover(fast, slow)
death = ta.crossunder(fast, slow)

plotshape(golden, "Golden", style=shape.circle, location=location.belowbar, color=color.green, size=size.normal, text="GC")
plotshape(death, "Death", style=shape.circle, location=location.abovebar, color=color.red, size=size.normal, text="DC")
bgcolor(fast > slow ? color.new(color.green, 94) : color.new(color.red, 94))
alertcondition(golden, "Golden Cross", "SMA50 crossed above SMA200")
alertcondition(death, "Death Cross", "SMA50 crossed below SMA200")
`,
  },
  {
    id: 'linreg-channel',
    name: 'Linear Regression Channel',
    nameFa: 'کانال رگرسیون خطی',
    category: 'volatility',
    kind: 'indicator',
    description: 'Linreg midline with standard-deviation channels',
    descriptionFa: 'خط میانی رگرسیون با کانال‌های انحراف معیار',
    code: `//@version=5
indicator("Linreg Channel", "LRCh", overlay=true)

len = input.int(50, "Length")
mult = input.float(2.0, "Deviation Mult", step=0.25)

lr = ta.linreg(close, len, 0)
sd = ta.stdev(close, len)

plot(lr, "Mid", color=color.aqua, linewidth=2)
pU = plot(lr + sd * mult, "Upper", color=color.gray)
pL = plot(lr - sd * mult, "Lower", color=color.gray)
fill(pU, pL, color=color.new(color.aqua, 94))

alertcondition(ta.crossover(close, lr + sd * mult), "Upper Break", "Price broke above the upper channel")
alertcondition(ta.crossunder(close, lr - sd * mult), "Lower Break", "Price broke below the lower channel")
`,
  },
]

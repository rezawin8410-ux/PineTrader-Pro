// Language reference data for the built-in Pine Script dictionary panel.
// Every entry is verified against the engine subset.

export interface RefEntry {
  group: 'ta' | 'math' | 'str' | 'color' | 'input' | 'plot' | 'strategy' | 'request' | 'util'
  name: string // e.g. "ta.sma"
  sig: string // signature
  desc: string // English description
  descFa: string // Persian description
  example: string // one-line insertable example
}

export const PINE_REFERENCE: RefEntry[] = [
  // ---------- ta.* moving averages ----------
  { group: 'ta', name: 'ta.sma', sig: 'ta.sma(source, length)', desc: 'Simple Moving Average — the mean of the last length values.', descFa: 'میانگین متحرک ساده — میانگین آخرین مقادیر.', example: 'ma = ta.sma(close, 20)' },
  { group: 'ta', name: 'ta.ema', sig: 'ta.ema(source, length)', desc: 'Exponential Moving Average — reacts faster to recent prices.', descFa: 'میانگین متحرک نمایی — واکنش سریع‌تر به قیمت‌های اخیر.', example: 'ma = ta.ema(close, 21)' },
  { group: 'ta', name: 'ta.rma', sig: 'ta.rma(source, length)', desc: 'Wilder Moving Average (used inside RSI/ATR/ADX).', descFa: 'میانگین وایلدر (داخل RSI/ATR/ADX استفاده می‌شود).', example: 'ma = ta.rma(close, 14)' },
  { group: 'ta', name: 'ta.wma', sig: 'ta.wma(source, length)', desc: 'Weighted Moving Average — recent bars get more weight.', descFa: 'میانگین متحرک وزنی — کندل‌های اخیر وزن بیشتر دارند.', example: 'ma = ta.wma(close, 20)' },
  { group: 'ta', name: 'ta.hma', sig: 'ta.hma(source, length)', desc: 'Hull Moving Average — very smooth with low lag.', descFa: 'میانگین هال — هموار با تاخیر کم.', example: 'ma = ta.hma(close, 21)' },
  { group: 'ta', name: 'ta.vwma', sig: 'ta.vwma(source, length)', desc: 'Volume Weighted Moving Average.', descFa: 'میانگین متحرک وزنی بر اساس حجم.', example: 'ma = ta.vwma(close, 20)' },
  { group: 'ta', name: 'ta.vwap', sig: 'ta.vwap', desc: 'Volume Weighted Average Price from the start of the series.', descFa: 'قیمت میانگین وزنی حجم از ابتدای سری.', example: 'plot(ta.vwap)' },
  { group: 'ta', name: 'ta.linreg', sig: 'ta.linreg(source, length, offset)', desc: 'Linear regression value of the line fit over length bars.', descFa: 'مقدار رگرسیون خطی روی length کندل.', example: 'lr = ta.linreg(close, 20, 0)' },
  // ---------- ta.* oscillators ----------
  { group: 'ta', name: 'ta.rsi', sig: 'ta.rsi(source, length)', desc: 'Relative Strength Index (0..100).', descFa: 'شاخص قدرت نسبی (۰ تا ۱۰۰).', example: 'r = ta.rsi(close, 14)' },
  { group: 'ta', name: 'ta.macd', sig: 'ta.macd(source, fast, slow, signal)', desc: 'Returns [macdLine, signalLine, histogram].', descFa: 'خروجی: [خط MACD، خط سیگنال، هیستوگرام].', example: '[m, s, h] = ta.macd(close, 12, 26, 9)' },
  { group: 'ta', name: 'ta.stoch', sig: 'ta.stoch(source, high, low, length)', desc: 'Stochastic %K (0..100).', descFa: 'استوکاستیک خام %K (۰ تا ۱۰۰).', example: 'k = ta.stoch(close, high, low, 14)' },
  { group: 'ta', name: 'ta.cci', sig: 'ta.cci(source, length)', desc: 'Commodity Channel Index — deviation from the average price.', descFa: 'شاخص کانال کالایی — فاصله از میانگین قیمت.', example: 'c = ta.cci(close, 20)' },
  { group: 'ta', name: 'ta.mfi', sig: 'ta.mfi(source, length)', desc: 'Money Flow Index — volume-weighted RSI (0..100).', descFa: 'شاخص جریان پول — RSI وزنی با حجم (۰ تا ۱۰۰).', example: 'm = ta.mfi(hlc3, 14)' },
  { group: 'ta', name: 'ta.wpr', sig: 'ta.wpr(length)', desc: 'Williams %R (-100..0).', descFa: 'ویلیامز %R (منفی ۱۰۰ تا صفر).', example: 'w = ta.wpr(14)' },
  { group: 'ta', name: 'ta.roc', sig: 'ta.roc(source, length)', desc: 'Rate of Change in percent.', descFa: 'نرخ تغییر به درصد.', example: 'rc = ta.roc(close, 10)' },
  { group: 'ta', name: 'ta.dmi', sig: 'ta.dmi(diLength, adxSmoothing)', desc: 'Returns [+DI, -DI, ADX] — trend strength and direction.', descFa: 'خروجی: [+DI، -DI، ADX] — قدرت و جهت روند.', example: '[diP, diM, adx] = ta.dmi(14, 14)' },
  { group: 'ta', name: 'ta.mom', sig: 'ta.mom(source, length)', desc: 'Momentum — raw difference with the past value.', descFa: 'مومنتوم — تفاوت خام با مقدار گذشته.', example: 'mo = ta.mom(close, 10)' },
  // ---------- ta.* trend / volatility ----------
  { group: 'ta', name: 'ta.atr', sig: 'ta.atr(length)', desc: 'Average True Range — volatility measure.', descFa: 'میانگین دامنه واقعی — سنجش نوسان.', example: 'a = ta.atr(14)' },
  { group: 'ta', name: 'ta.tr', sig: 'ta.tr(handle_na)', desc: 'True Range of the current bar.', descFa: 'دامنه واقعی کندل جاری.', example: 't = ta.tr' },
  { group: 'ta', name: 'ta.bb', sig: 'ta.bb(source, length, mult)', desc: 'Bollinger Bands — returns [middle, upper, lower].', descFa: 'باندهای بولینگر — خروجی: [میانه، بالا، پایین].', example: '[mid, up, lo] = ta.bb(close, 20, 2)' },
  { group: 'ta', name: 'ta.kc', sig: 'ta.kc(source, length, mult)', desc: 'Keltner Channel — returns [upper, middle, lower].', descFa: 'کانال کلتنر — خروجی: [بالا، میانه، پایین].', example: '[u, m, l] = ta.kc(close, 20, 2)' },
  { group: 'ta', name: 'ta.supertrend', sig: 'ta.supertrend(factor, atrLength)', desc: 'ATR trailing stop — returns [supertrend, direction(-1 up / 1 down)].', descFa: 'حد متحرک ATR — خروجی: [خط، جهت].', example: '[st, dir] = ta.supertrend(3, 10)' },
  { group: 'ta', name: 'ta.sar', sig: 'ta.sar(start, inc, max)', desc: 'Parabolic SAR — trailing stop-and-reverse points.', descFa: 'پارابولیک SAR — نقاط حد متحرک و برگشت.', example: 'sr = ta.sar(0.02, 0.02, 0.2)' },
  { group: 'ta', name: 'ta.stdev', sig: 'ta.stdev(source, length)', desc: 'Standard deviation over the window.', descFa: 'انحراف معیار در بازه.', example: 'sd = ta.stdev(close, 20)' },
  { group: 'ta', name: 'ta.bbw', sig: 'ta.bbw(source, length, mult)', desc: 'Bollinger Bands Width — squeeze detection.', descFa: 'عرض باندهای بولینگر — تشخیص فشردگی.', example: 'w = ta.bbw(close, 20, 2)' },
  // ---------- ta.* signals / lookups ----------
  { group: 'ta', name: 'ta.crossover', sig: 'ta.crossover(a, b)', desc: 'true when a crosses above b.', descFa: 'وقتی a از b به بالا عبور کند true.', example: 'buy = ta.crossover(fast, slow)' },
  { group: 'ta', name: 'ta.crossunder', sig: 'ta.crossunder(a, b)', desc: 'true when a crosses below b.', descFa: 'وقتی a از b به پایین عبور کند true.', example: 'sell = ta.crossunder(fast, slow)' },
  { group: 'ta', name: 'ta.cross', sig: 'ta.cross(a, b)', desc: 'true on any crossover in either direction.', descFa: 'هر نوع عبور در هر جهت.', example: 'x = ta.cross(fast, slow)' },
  { group: 'ta', name: 'ta.highest', sig: 'ta.highest(source, length)', desc: 'Highest value of the last length bars.', descFa: 'بیشترین مقدار در آخرین کندل‌ها.', example: 'hh = ta.highest(high, 20)' },
  { group: 'ta', name: 'ta.lowest', sig: 'ta.lowest(source, length)', desc: 'Lowest value of the last length bars.', descFa: 'کمترین مقدار در آخرین کندل‌ها.', example: 'll = ta.lowest(low, 20)' },
  { group: 'ta', name: 'ta.change', sig: 'ta.change(source, length)', desc: 'Difference with the value length bars ago.', descFa: 'اختلاف با مقدار length کندل قبل.', example: 'ch = ta.change(close, 1)' },
  { group: 'ta', name: 'ta.cum', sig: 'ta.cum(source)', desc: 'Running total (cumulative sum) of the series.', descFa: 'مجموع تجمعی سری.', example: 'c = ta.cum(volume)' },
  { group: 'ta', name: 'ta.obv', sig: 'ta.obv', desc: 'On Balance Volume — cumulative volume flow.', descFa: 'حجم متوازن — جریان تجمعی حجم.', example: 'o = ta.obv' },
  { group: 'ta', name: 'ta.barssince', sig: 'ta.barssince(condition)', desc: 'Number of bars since the condition was last true.', descFa: 'تعداد کندل از آخرین بار درست شدن شرط.', example: 'b = ta.barssince(cross)' },
  { group: 'ta', name: 'ta.valuewhen', sig: 'ta.valuewhen(condition, source, occurrence)', desc: 'Value of source when the condition was true (0 = last).', descFa: 'مقدار منبع وقتی شرط درست بود (صفر = آخرین).', example: 'v = ta.valuewhen(cross, close, 0)' },
  { group: 'ta', name: 'ta.rising', sig: 'ta.rising(source, length)', desc: 'true when the value rose for length consecutive bars.', descFa: 'وقتی مقدار length کندل پیوسته صعودی بوده true.', example: 'up = ta.rising(close, 5)' },
  { group: 'ta', name: 'ta.falling', sig: 'ta.falling(source, length)', desc: 'true when the value fell for length consecutive bars.', descFa: 'وقتی مقدار length کندل پیوسته نزولی بوده true.', example: 'dn = ta.falling(close, 5)' },
  { group: 'ta', name: 'ta.pivothigh', sig: 'ta.pivothigh(source, left, right)', desc: 'Price of a swing high with left/right confirmation bars (na otherwise).', descFa: 'قیمت سقف چرخشی با کندل‌های تایید چپ/راست (در غیر این صورت na).', example: 'ph = ta.pivothigh(high, 5, 5)' },
  { group: 'ta', name: 'ta.pivotlow', sig: 'ta.pivotlow(source, left, right)', desc: 'Price of a swing low with left/right confirmation bars (na otherwise).', descFa: 'قیمت کف چرخشی با کندل‌های تایید چپ/راست.', example: 'pl = ta.pivotlow(low, 5, 5)' },
  { group: 'ta', name: 'ta.fixnan', sig: 'ta.fixnan(source)', desc: 'Replaces na values with the last non-na value.', descFa: 'مقادیر na را با آخرین مقدار معتبر پر می‌کند.', example: 'f = ta.fixnan(pivot)' },
  // ---------- request.* ----------
  { group: 'request', name: 'request.security', sig: 'request.security(symbol, timeframe, expression)', desc: 'Multi-timeframe data. Supported: same symbol with a timeframe higher than the chart (e.g. "D", "4h"). Returns one value or a tuple; each chart bar gets the last confirmed HTF value. Higher-timeframe bars close at fixed UTC boundaries (1D / 1w).', descFa: 'دیتای چند تایم‌فریمی. نماد فعلی با تایم‌فریم بالاتر از چارت (مثل «D»). خروجی یک مقدار یا تاپل؛ هر کندل چارت آخرین مقدار تاییدشده تایم‌فریم بالاتر را می‌گیرد.', example: 'dEma = request.security(syminfo.tickerid, "D", ta.ema(close, 10))' },
  // ---------- math.* ----------
  { group: 'math', name: 'math.abs', sig: 'math.abs(x)', desc: 'Absolute value.', descFa: 'قدرمطلق.', example: 'a = math.abs(change)' },
  { group: 'math', name: 'math.max', sig: 'math.max(x, y, ...)', desc: 'Largest of the arguments.', descFa: 'بزرگ‌ترین ورودی‌ها.', example: 'm = math.max(high, 0)' },
  { group: 'math', name: 'math.min', sig: 'math.min(x, y, ...)', desc: 'Smallest of the arguments.', descFa: 'کوچک‌ترین ورودی‌ها.', example: 'm = math.min(low, close)' },
  { group: 'math', name: 'math.pow', sig: 'math.pow(base, exp)', desc: 'Base raised to the exponent.', descFa: 'توان.', example: 'p = math.pow(2, 8)' },
  { group: 'math', name: 'math.sqrt', sig: 'math.sqrt(x)', desc: 'Square root.', descFa: 'جذر.', example: 's = math.sqrt(9)' },
  { group: 'math', name: 'math.round', sig: 'math.round(x, precision)', desc: 'Rounds to precision decimals (default integer).', descFa: 'رند کردن با دقت دلخواه.', example: 'r = math.round(price, 2)' },
  { group: 'math', name: 'math.floor', sig: 'math.floor(x)', desc: 'Rounds down.', descFa: 'گرد به پایین.', example: 'f = math.floor(3.7)' },
  { group: 'math', name: 'math.ceil', sig: 'math.ceil(x)', desc: 'Rounds up.', descFa: 'گرد به بالا.', example: 'c = math.ceil(3.2)' },
  { group: 'math', name: 'math.log', sig: 'math.log(x)', desc: 'Natural logarithm.', descFa: 'لگاریتم طبیعی.', example: 'l = math.log(close)' },
  { group: 'math', name: 'math.exp', sig: 'math.exp(x)', desc: 'e raised to the power x.', descFa: 'توان e.', example: 'e = math.exp(1)' },
  { group: 'math', name: 'math.sign', sig: 'math.sign(x)', desc: 'Sign: 1, 0 or -1.', descFa: 'علامت: ۱، صفر یا منفی ۱.', example: 's = math.sign(change)' },
  { group: 'math', name: 'math.avg', sig: 'math.avg(x, y, ...)', desc: 'Average of the arguments.', descFa: 'میانگین ورودی‌ها.', example: 'a = math.avg(open, close)' },
  { group: 'math', name: 'math.sum', sig: 'math.sum(x, y, ...)', desc: 'Sum of the arguments.', descFa: 'جمع ورودی‌ها.', example: 's = math.sum(1, 2, 3)' },
  // ---------- str.* ----------
  { group: 'str', name: 'str.tostring', sig: 'str.tostring(value, format)', desc: 'Converts a value to a string (optional number format).', descFa: 'تبدیل مقدار به رشته.', example: 's = str.tostring(close, "#.##")' },
  { group: 'str', name: 'str.tonumber', sig: 'str.tonumber(s)', desc: 'Parses a string to a number (na on failure).', descFa: 'تبدیل رشته به عدد.', example: 'n = str.tonumber("42")' },
  { group: 'str', name: 'str.length', sig: 'str.length(s)', desc: 'Length of a string.', descFa: 'طول رشته.', example: 'l = str.length("abc")' },
  { group: 'str', name: 'str.contains', sig: 'str.contains(s, sub)', desc: 'true when s contains the substring.', descFa: 'وقتی رشته شامل زیررشته باشد true.', example: 'c = str.contains(sym, "BTC")' },
  { group: 'str', name: 'str.upper', sig: 'str.upper(s)', desc: 'Converts to upper case.', descFa: 'به حروف بزرگ.', example: 'u = str.upper(s)' },
  { group: 'str', name: 'str.lower', sig: 'str.lower(s)', desc: 'Converts to lower case.', descFa: 'به حروف کوچک.', example: 'l = str.lower(s)' },
  { group: 'str', name: 'str.concat', sig: 'str.concat(a, b, ...)', desc: 'Concatenates strings and numbers.', descFa: 'چسباندن رشته‌ها و اعداد.', example: 'msg = str.concat("RSI=", str.tostring(r))' },
  // ---------- color.* ----------
  { group: 'color', name: 'color.new', sig: 'color.new(color, transp)', desc: 'Applies transparency: 0 = opaque, 100 = fully transparent.', descFa: 'شفافیت: صفر = کاملا مات، صد = کاملا شفاف.', example: 'c = color.new(color.green, 80)' },
  { group: 'color', name: 'color.rgb', sig: 'color.rgb(r, g, b, transp)', desc: 'Builds a color from RGB components (transp 0..100).', descFa: 'ساخت رنگ از اجزای RGB.', example: 'c = color.rgb(41, 98, 255, 50)' },
  { group: 'color', name: 'color.from_gradient', sig: 'color.from_gradient(value, bottom, top, colBottom, colTop)', desc: 'Interpolates between two colors by value.', descFa: 'درون‌یابی بین دو رنگ بر اساس مقدار.', example: 'col = color.from_gradient(rsi, 0, 100, color.red, color.green)' },
  { group: 'color', name: 'color.r/g/b/t', sig: 'color.r(col) ...', desc: 'Access red / green / blue / transparency components.', descFa: 'دسترسی به اجزای قرمز/سبز/آبی/شفافیت.', example: 'rr = color.r(color.blue)' },
  // ---------- input.* ----------
  { group: 'input', name: 'input.int', sig: 'input.int(defval, title, minval, maxval, step, group, tooltip, inline)', desc: 'Integer input — appears automatically in the Params panel and is optimizable by the backtest optimizer.', descFa: 'ورودی عدد صحیح — در پنل پارامترها ظاهر می‌شود و در بهینه‌ساز بک‌تست قابل تست است.', example: 'len = input.int(14, "Length", minval=1)' },
  { group: 'input', name: 'input.float', sig: 'input.float(defval, title, minval, maxval, step, group, tooltip, inline)', desc: 'Decimal number input.', descFa: 'ورودی عدد اعشاری.', example: 'mult = input.float(2.0, "Multiplier", step=0.1)' },
  { group: 'input', name: 'input.bool', sig: 'input.bool(defval, title, group, tooltip, inline)', desc: 'True/false switch input.', descFa: 'ورودی کلید روشن/خاموش.', example: 'show = input.bool(true, "Show signals")' },
  { group: 'input', name: 'input.string', sig: 'input.string(defval, title, options, group, tooltip, inline)', desc: 'Text input with optional dropdown options.', descFa: 'ورودی متنی با گزینه‌های کشویی.', example: 'ma = input.string("EMA", "MA Type", options=["EMA", "SMA"])' },
  { group: 'input', name: 'input.color', sig: 'input.color(defval, title, group, tooltip, inline)', desc: 'Color picker input.', descFa: 'ورودی انتخاب رنگ.', example: 'col = input.color(color.aqua, "Color")' },
  { group: 'input', name: 'input.source', sig: 'input.source(defval, title, group, tooltip)', desc: 'Price source selector (close, hl2, ...).', descFa: 'انتخاب منبع قیمت.', example: 'src = input.source(close, "Source")' },
  // ---------- plotting ----------
  { group: 'plot', name: 'plot', sig: 'plot(series, title, color, linewidth, style, histbase, display)', desc: 'Draws a series on the chart. Styles: style_line, style_histogram, style_columns, style_circles, style_area, style_stepline.', descFa: 'رسم سری روی چارت با استایل‌های مختلف.', example: 'plot(myEma, "EMA", color=color.aqua, linewidth=2)' },
  { group: 'plot', name: 'plotshape', sig: 'plotshape(condition, title, style, location, color, size, text)', desc: 'Draws a marker when condition is true. Shapes: shape.triangleup, shape.triangledown, shape.labelup, shape.labeldown, shape.circle, shape.square, shape.cross. Locations: location.abovebar, location.belowbar, location.top, location.bottom.', descFa: 'رسم علامت وقتی شرط درست است.', example: 'plotshape(buy, "Buy", style=shape.labelup, location=location.belowbar, color=color.green, text="Buy")' },
  { group: 'plot', name: 'hline', sig: 'hline(price, title, color, linestyle)', desc: 'Horizontal level line. Styles: hline.style_solid, hline.style_dashed, hline.style_dotted.', descFa: 'خط سطح افقی.', example: 'hline(70, "OB", color=color.red, linestyle=hline.style_dashed)' },
  { group: 'plot', name: 'fill', sig: 'fill(plotA, plotB, color, title)', desc: 'Fills the space between two plot() handles.', descFa: 'پر کردن فضای بین دو پلات.', example: 'fill(pU, pL, color=color.new(color.aqua, 90))' },
  { group: 'plot', name: 'bgcolor', sig: 'bgcolor(color)', desc: 'Background color of the chart pane for the bar.', descFa: 'رنگ پس‌زمینه چارت در آن کندل.', example: 'bgcolor(cond ? color.new(color.green, 85) : na)' },
  { group: 'plot', name: 'barcolor', sig: 'barcolor(color)', desc: 'Colors the candle bodies.', descFa: 'رنگ بدنه کندل‌ها.', example: 'barcolor(close > open ? color.green : color.red)' },
  { group: 'plot', name: 'indicator', sig: 'indicator(title, shorttitle, overlay, precision, format)', desc: 'Script declaration. overlay=true draws on the price chart, otherwise a separate pane.', descFa: 'اعلام اسکریپت اندیکاتور.', example: 'indicator("My Ind", "MI", overlay=true)' },
  { group: 'plot', name: 'alertcondition', sig: 'alertcondition(condition, title, message)', desc: 'Registers a named condition usable by the Alerts tab and the market screener.', descFa: 'ثبت شرط هشدار برای تب هشدارها و اسکرینر.', example: 'alertcondition(cross, "EMA Cross", "EMA crossed")' },
  { group: 'plot', name: 'alert', sig: 'alert(message)', desc: 'Fires an alert message on the last bar when the script runs live.', descFa: 'ارسال پیام هشدار در کندل آخر.', example: 'if cond\n    alert("Signal!")' },
  { group: 'plot', name: 'nz / na', sig: 'nz(x, replacement) · na(x)', desc: 'nz replaces na with a value (default 0); na(x) checks for na.', descFa: 'nz مقدار na را جایگزین می‌کند؛ na(x) بررسی می‌کند.', example: 'v = nz(pivot, 0.0)' },
  // ---------- strategy.* ----------
  { group: 'strategy', name: 'strategy', sig: 'strategy(title, shorttitle, overlay, initial_capital, commission_value, pyramiding)', desc: 'Script declaration for backtestable strategies.', descFa: 'اعلام اسکریپت استراتژی قابل بک‌تست.', example: 'strategy("My Strat", "MS", overlay=true, initial_capital=10000)' },
  { group: 'strategy', name: 'strategy.entry', sig: 'strategy.entry(id, direction)', desc: 'Opens (or reverses into) a position. direction = strategy.long / strategy.short.', descFa: 'باز کردن پوزیشن خرید یا فروش.', example: 'strategy.entry("Long", strategy.long)' },
  { group: 'strategy', name: 'strategy.close', sig: 'strategy.close(id) · strategy.close_all()', desc: 'Closes the position with the given entry id.', descFa: 'بستن پوزیشن با شناسه ورود.', example: 'strategy.close("Long")' },
  { group: 'strategy', name: 'strategy.exit', sig: 'strategy.exit(id, from_entry, stop, limit)', desc: 'Bracket exit: stop-loss and/or take-profit prices for an entry.', descFa: 'خروج با حد ضرر و حد سود برای یک ورود.', example: 'strategy.exit("X", "Long", stop=low*0.98, limit=high*1.05)' },
  { group: 'strategy', name: 'strategy.* properties', sig: 'strategy.equity · strategy.position_avg_price · strategy.position_size · strategy.netprofit', desc: 'Read live backtest state from inside the script.', descFa: 'خواندن وضعیت بک‌تست داخل اسکریپت.', example: 'stopLevel = strategy.position_avg_price * 0.97' },
  // ---------- language ----------
  { group: 'util', name: 'if / else', sig: 'if cond\n    ...\nelse\n    ...', desc: 'Conditional blocks (also usable as an expression: x = if cond ... ).', descFa: 'بلوک‌های شرطی (به‌صورت عبارت هم قابل استفاده است).', example: 'if close > ma\n    strategy.entry("L", strategy.long)' },
  { group: 'util', name: 'for', sig: 'for i = 0 to 10 by 1\n    ...', desc: 'Counting loop.', descFa: 'حلقه شمارشی.', example: 'for i = 1 to 3\n    total += i' },
  { group: 'util', name: 'var', sig: 'var x = 0', desc: 'Declares a variable initialized once that keeps its value across bars (history x[1] works).', descFa: 'متغیری که فقط یک بار مقداردهی می‌شود و مقدارش بین کندل‌ها حفظ می‌شود.', example: 'var count = 0\ncount += 1' },
  { group: 'util', name: 'history []', sig: 'close[1] · myVar[2]', desc: 'Accesses the value N bars ago for built-ins and user variables.', descFa: 'دسترسی به مقدار N کندل قبل.', example: 'prev = close[1]' },
  { group: 'util', name: 'user functions', sig: 'f(x) =>\n    r = x * 2\n    r', desc: 'Custom functions with => syntax; stateful ones keep ta.* state per call site.', descFa: 'توابع سفارشی با علامت =>.', example: 'double(x) =>\n    x * 2' },
  { group: 'util', name: 'ternary ?: ', sig: 'cond ? a : b', desc: 'Inline conditional expression.', descFa: 'عبارت شرطی یک‌خطی.', example: 'col = up ? color.green : color.red' },
]

export const REF_GROUPS: { id: RefEntry['group']; label: string; labelFa: string }[] = [
  { id: 'ta', label: 'Indicators (ta)', labelFa: 'اندیکاتورها (ta)' },
  { id: 'request', label: 'Multi-timeframe (request)', labelFa: 'چند تایم‌فریم (request)' },
  { id: 'math', label: 'Math (math)', labelFa: 'ریاضی (math)' },
  { id: 'str', label: 'Strings (str)', labelFa: 'رشته‌ها (str)' },
  { id: 'color', label: 'Colors (color)', labelFa: 'رنگ‌ها (color)' },
  { id: 'input', label: 'Inputs (input)', labelFa: 'ورودی‌ها (input)' },
  { id: 'plot', label: 'Plotting & alerts', labelFa: 'رسم و هشدار' },
  { id: 'strategy', label: 'Strategy', labelFa: 'استراتژی' },
  { id: 'util', label: 'Language', labelFa: 'زبان' },
]

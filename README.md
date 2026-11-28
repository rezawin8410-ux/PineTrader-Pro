# PineTrader Pro

**Write, run and backtest TradingView Pine Script v5 — entirely in your browser, on live Binance data.**

[![Live on GitHub Pages](https://img.shields.io/badge/▶%20Open%20the%20app-GitHub%20Pages-success)](https://rezawin8410-ux.github.io/PineTrader-Pro/)
[![License](https://img.shields.io/badge/license-private-lightgrey)]()

PineTrader Pro is a full Pine Script studio: a custom v5 interpreter executes indicators and
strategies bar-by-bar on real Binance OHLCV candles, draws them on a TradingView-style chart,
and backtests strategies with commission, slippage and position sizing — plus an AI assistant
that writes, explains and repairs scripts.

## Run it

- **No install (static build):** [github pages app](https://rezawin8410-ux.github.io/PineTrader-Pro/) —
  everything runs client-side; scripts, watchlists, alerts and drawings are stored in your browser,
  and the AI assistant works with your own OpenAI-compatible key (Settings → AI).
- **Full server build:** `npm install && npm run dev` — adds server-side script storage (Prisma/SQLite),
  built-in AI fallback and background alert delivery.

## What's inside

| Area | Features |
| --- | --- |
| **Pine engine** | Subset Pine v5 interpreter (lexer → parser → engine): `ta.*` (~35 functions incl. supertrend, mfi, cci, obv, sar, pivots), `math/str/color/input` namespaces, history `[n]`, user functions, `if/for`, strategies with brackets |
| **Chart** | lightweight-charts v5, candles / Heikin Ashi / line / area, trade entry-exit markers, normalized overlay of a second symbol, drawing tools, light & dark themes |
| **Studio** | CodeMirror editor with Pine highlighting, 51 templates, params panel, function dictionary, per-bar debug vars, import/export, version history |
| **Backtest** | Equity curve, Sharpe / PF / win-rate / drawdown, grid-search optimizer with combo preview, AI optimizer coach, A/B strategy comparison, weekday & hour heatmaps, CSV export |
| **AI assistant** | Generate / fix / explain / review / ideas / backtest coach / scan interpretation, self-healing output (every generated script is compile-checked and auto-repaired), Strategy Lab archetypes |
| **Alerts** | Price / MA-cross / script-condition triggers, compound AND/OR logic, Telegram + webhook delivery |
| **Screener** | Top-volume market scan across 120 USDT pairs running your script per symbol |

## Tech stack

Next.js 16 (App Router) · TypeScript · Tailwind 4 · lightweight-charts v5 · CodeMirror 6 ·
Prisma + SQLite (server mode) · PWA (installable on Android)

## Deployment

- **GitHub Pages (static):** `bash scripts/build-static.sh` produces `out/` — the client-side shim
  in `src/lib/static-shim.ts` serves every `/api/*` endpoint from the browser (direct Binance fetch,
  localStorage persistence, browser-side AI/Telegram calls). Deployed automatically by
  `.github/workflows/pages.yml` on every push to `main`.
- **Server build:** `npm run build` (standalone output) — run with `npm run start`.

> Not financial advice. Backtest results are simulated on the bundled subset interpreter and may
> differ from TradingView or live execution.

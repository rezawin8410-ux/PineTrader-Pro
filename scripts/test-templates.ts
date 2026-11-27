// Test all templates against the engine
import { runPineScript, validatePineScript } from '../src/lib/pine/engine'
import { PINE_TEMPLATES } from '../src/lib/pine/examples'
import type { Bar } from '../src/lib/pine/types'

function makeBars(n: number): Bar[] {
  let price = 45000
  const bars: Bar[] = []
  let seed = 7
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const t0 = Math.floor(Date.now() / 1000) - n * 3600
  for (let i = 0; i < n; i++) {
    const drift = Math.sin(i / 25) * 60
    const open = price
    const close = price + (rand() - 0.48) * 400 + drift * 0.02
    const high = Math.max(open, close) + rand() * 150
    const low = Math.min(open, close) - rand() * 150
    bars.push({ time: t0 + i * 3600, open, high, low, close, volume: 100 + rand() * 900 })
    price = close
  }
  return bars
}

const bars = makeBars(600)
let fail = 0
for (const t of PINE_TEMPLATES) {
  const v = validatePineScript(t.code)
  if (!v.ok) {
    console.log(`FAIL(parsE) ${t.id}: line ${v.error?.line}: ${v.error?.message}`)
    fail++
    continue
  }
  const r = runPineScript(t.code, bars, { symbol: 'BTCUSDT', timeFrame: '1h' })
  if (!r.ok) {
    console.log(`FAIL(run) ${t.id}: line ${r.error?.line}: ${r.error?.message}`)
    fail++
    continue
  }
  const info = [
    `plots=${r.plots.length}`,
    `shapes=${r.shapes.reduce((a, s) => a + s.markers.length, 0)}`,
    r.strategy ? `trades=${r.strategy.totalTrades} net=${r.strategy.netProfitPct.toFixed(1)}% wr=${r.strategy.winRate.toFixed(0)}%` : null,
    r.alertConditions.length ? `alerts=${r.alertConditions.length}` : null,
  ]
    .filter(Boolean)
    .join(' ')
  console.log(`PASS ${t.id} (${r.runtimeMs}ms) — ${info}`)
}
console.log(fail === 0 ? '\nAll templates OK' : `\n${fail} FAILED`)
process.exit(fail > 0 ? 1 : 0)

// /api/alerts — list & create alerts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const alerts = await db.alert.findMany({
    orderBy: { createdAt: 'desc' },
    include: { events: { orderBy: { createdAt: 'desc' }, take: 5 } },
  })
  return NextResponse.json({ data: alerts })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body.symbol !== 'string') {
    return NextResponse.json({ error: 'symbol is required' }, { status: 400 })
  }
  const alert = await db.alert.create({
    data: {
      symbol: body.symbol.toUpperCase(),
      interval: body.interval || '15m',
      kind: ['price_above', 'price_below', 'script_condition', 'ma_cross'].includes(body.kind)
        ? body.kind
        : 'price_above',
      threshold: typeof body.threshold === 'number' ? body.threshold : null,
      scriptId: body.scriptId || null,
      conditionTitle: body.conditionTitle || null,
      message: body.message || null,
      // ma_cross params embedded in message as JSON string
      // compound conditions
      logic: body.logic === 'all' ? 'all' : 'any',
      priceCond: body.priceCond === 'above' || body.priceCond === 'below' ? body.priceCond : null,
      priceValue: typeof body.priceValue === 'number' ? body.priceValue : null,
      // delivery channels
      notifyTelegram: Boolean(body.notifyTelegram),
      notifyWebhook: Boolean(body.notifyWebhook),
      enabled: true,
    },
    include: { events: true },
  })
  return NextResponse.json({ data: alert }, { status: 201 })
}

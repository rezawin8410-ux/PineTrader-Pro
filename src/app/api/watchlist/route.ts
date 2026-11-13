// /api/watchlist — list & add symbols
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const items = await db.watchItem.findMany({ orderBy: { createdAt: 'asc' } })
  return NextResponse.json({ data: items.map((i) => i.symbol) })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body.symbol !== 'string') {
    return NextResponse.json({ error: 'symbol is required' }, { status: 400 })
  }
  const symbol = body.symbol.toUpperCase()
  await db.watchItem.upsert({
    where: { symbol },
    update: {},
    create: { symbol },
  })
  return NextResponse.json({ ok: true }, { status: 201 })
}

export async function DELETE(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get('symbol')
  if (!symbol) return NextResponse.json({ error: 'symbol is required' }, { status: 400 })
  await db.watchItem.delete({ where: { symbol: symbol.toUpperCase() } }).catch(() => null)
  return NextResponse.json({ ok: true })
}

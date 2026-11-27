// /api/drawings — list by symbol+interval, create, delete
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get('symbol')
  const interval = req.nextUrl.searchParams.get('interval')
  if (!symbol || !interval) {
    return NextResponse.json({ error: 'symbol and interval required' }, { status: 400 })
  }
  const drawings = await db.drawing.findMany({
    where: { symbol: symbol.toUpperCase(), interval },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json({ data: drawings })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body.symbol !== 'string' || typeof body.tool !== 'string' || !Array.isArray(body.points)) {
    return NextResponse.json({ error: 'symbol, tool and points are required' }, { status: 400 })
  }
  const drawing = await db.drawing.create({
    data: {
      symbol: body.symbol.toUpperCase(),
      interval: body.interval || '1h',
      tool: body.tool,
      points: JSON.stringify(body.points),
      text: typeof body.text === 'string' ? body.text.slice(0, 200) : null,
      color: body.color || '#2962FF',
    },
  })
  return NextResponse.json({ data: drawing }, { status: 201 })
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id')
  const all = req.nextUrl.searchParams.get('all')
  if (all) {
    const symbol = req.nextUrl.searchParams.get('symbol')
    const interval = req.nextUrl.searchParams.get('interval')
    if (symbol && interval) {
      await db.drawing.deleteMany({ where: { symbol: symbol.toUpperCase(), interval } })
    } else {
      await db.drawing.deleteMany({})
    }
    return NextResponse.json({ ok: true })
  }
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })
  await db.drawing.delete({ where: { id } }).catch(() => null)
  return NextResponse.json({ ok: true })
}

// /api/scripts — list & create Pine scripts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const scripts = await db.script.findMany({
    orderBy: { updatedAt: 'desc' },
    select: { id: true, name: true, type: true, updatedAt: true },
  })
  return NextResponse.json({ data: scripts })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body.name !== 'string' || typeof body.code !== 'string') {
    return NextResponse.json({ error: 'name and code are required' }, { status: 400 })
  }
  const script = await db.script.create({
    data: {
      name: body.name.slice(0, 100),
      code: body.code,
      type: body.type === 'strategy' ? 'strategy' : 'indicator',
    },
  })
  return NextResponse.json({ data: script }, { status: 201 })
}

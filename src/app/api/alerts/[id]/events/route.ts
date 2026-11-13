// /api/alerts/[id]/events — record alert trigger event
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body || typeof body.price !== 'number') {
    return NextResponse.json({ error: 'price is required' }, { status: 400 })
  }
  const event = await db.alertEvent.create({
    data: {
      alertId: id,
      price: body.price,
      message: body.message || 'Alert triggered',
    },
  })
  await db.alert
    .update({
      where: { id },
      data: {
        triggeredCount: { increment: 1 },
        lastTriggeredAt: new Date(),
        status: 'triggered',
      },
    })
    .catch(() => null)
  return NextResponse.json({ data: event }, { status: 201 })
}

// /api/alerts/[id] — update (enable/disable/pause), delete
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'invalid body' }, { status: 400 })
  const data: Record<string, string | boolean | number | Date | null> = {}
  if (typeof body.enabled === 'boolean') data.enabled = body.enabled
  if (body.enabled === false) data.status = 'paused'
  if (body.enabled === true) data.status = 'active'
  if (typeof body.status === 'string') data.status = body.status
  if (typeof body.message === 'string') data.message = body.message
  if (typeof body.lastTriggeredAt !== 'undefined') data.lastTriggeredAt = new Date(body.lastTriggeredAt)
  if (typeof body.notifyTelegram === 'boolean') data.notifyTelegram = body.notifyTelegram
  if (typeof body.notifyWebhook === 'boolean') data.notifyWebhook = body.notifyWebhook
  if (body.logic === 'any' || body.logic === 'all') data.logic = body.logic
  if (body.priceCond === 'above' || body.priceCond === 'below' || body.priceCond === null) data.priceCond = body.priceCond
  if (body.priceValue === null || typeof body.priceValue === 'number') data.priceValue = body.priceValue
  const alert = await db.alert.update({ where: { id }, data }).catch(() => null)
  if (!alert) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ data: alert })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await db.alert.delete({ where: { id } }).catch(() => null)
  return NextResponse.json({ ok: true })
}

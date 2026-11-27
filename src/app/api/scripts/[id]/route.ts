// /api/scripts/[id] — get, update, delete
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const script = await db.script.findUnique({ where: { id } })
  if (!script) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ data: script })
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'invalid body' }, { status: 400 })
  const data: Record<string, string> = {}
  if (typeof body.name === 'string') data.name = body.name.slice(0, 100)
  if (typeof body.code === 'string') data.code = body.code
  if (body.type === 'strategy' || body.type === 'indicator') data.type = body.type
  const existing = await db.script.findUnique({ where: { id } }).catch(() => null)
  if (!existing) return NextResponse.json({ error: 'not found' }, { status: 404 })
  // keep a version snapshot when the code changes (max 30 kept)
  if (typeof data.code === 'string' && data.code !== existing.code) {
    await db.scriptVersion.create({ data: { scriptId: id, code: existing.code } }).catch(() => null)
    const versions = await db.scriptVersion
      .findMany({ where: { scriptId: id }, orderBy: { createdAt: 'desc' }, skip: 30, select: { id: true } })
      .catch(() => [])
    for (const v of versions) await db.scriptVersion.delete({ where: { id: v.id } }).catch(() => null)
  }
  const script = await db.script.update({ where: { id }, data }).catch(() => null)
  if (!script) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ data: script })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await db.script.delete({ where: { id } }).catch(() => null)
  return NextResponse.json({ ok: true })
}

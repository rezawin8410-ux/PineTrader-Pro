// /api/scripts/[id]/versions — list version history & restore a version
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const MAX_VERSIONS = 30

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const versions = await db.scriptVersion.findMany({
    where: { scriptId: id },
    orderBy: { createdAt: 'desc' },
    take: MAX_VERSIONS,
    select: { id: true, createdAt: true },
  })
  // include a short preview of each version's first line
  const withPreview = await Promise.all(
    versions.map(async (v) => {
      const full = await db.scriptVersion.findUnique({ where: { id: v.id } })
      const firstLine = (full?.code ?? '').split('\n').find((l) => l.trim().length > 0) ?? ''
      return { ...v, preview: firstLine.slice(0, 80) }
    })
  )
  return NextResponse.json({ data: withPreview })
}

// restore: POST { versionId } — saves the current code as a new version first, then applies the old one
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body || typeof body.versionId !== 'string') {
    return NextResponse.json({ error: 'versionId is required' }, { status: 400 })
  }
  const script = await db.script.findUnique({ where: { id } })
  if (!script) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const version = await db.scriptVersion.findUnique({ where: { id: body.versionId } })
  if (!version || version.scriptId !== id) {
    return NextResponse.json({ error: 'version not found' }, { status: 404 })
  }
  // save current state as a version before overwriting
  await db.scriptVersion.create({
    data: { scriptId: id, code: script.code },
  })
  const updated = await db.script.update({
    where: { id },
    data: { code: version.code, updatedAt: new Date() },
  })
  // prune old versions beyond MAX_VERSIONS
  const all = await db.scriptVersion.findMany({
    where: { scriptId: id },
    orderBy: { createdAt: 'desc' },
    skip: MAX_VERSIONS,
    select: { id: true },
  })
  for (const v of all) await db.scriptVersion.delete({ where: { id: v.id } }).catch(() => null)
  return NextResponse.json({ data: updated })
}

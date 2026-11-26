import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// Reached only through middleware, which already enforced role === 'admin'
// for every /api/admin/* path — no extra check needed here.

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const departmentKey = searchParams.get('departmentKey')
  const shift = searchParams.get('shift')
  // Histórico de uma célula do quadro (setor + turno): devolve tudo de uma vez
  // (o cliente filtra por campo), então o teto é maior que o da lista paginada.
  const isCellHistory = !!departmentKey && !!shift
  const limit = Math.min(parseInt(searchParams.get('limit') ?? '50', 10) || 50, isCellHistory ? 1000 : 200)
  const cursor = searchParams.get('cursor')
  const action = searchParams.get('action')
  const username = searchParams.get('username')

  const where: Record<string, unknown> = {}
  if (action) where.action = action
  if (isCellHistory) {
    where.action = 'attendance.update'
    where.AND = [
      { details: { path: ['departmentKey'], equals: departmentKey } },
      { details: { path: ['shift'], equals: shift } },
    ]
  }
  if (username) where.username = { contains: username, mode: 'insensitive' }

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })

  const hasMore = logs.length > limit
  const items = hasMore ? logs.slice(0, limit) : logs

  return NextResponse.json({
    items,
    nextCursor: hasMore ? items[items.length - 1].id : null,
  })
}

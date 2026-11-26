import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, verifySession } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value
  const session = token ? await verifySession(token) : null

  if (!session) {
    return NextResponse.json({ user: null }, { status: 200 })
  }

  // group lido do banco (não está no JWT) para refletir mudanças do admin sem novo login
  const dbUser = await prisma.user.findUnique({ where: { id: session.sub }, select: { group: true } })

  return NextResponse.json({
    user: { username: session.username, role: session.role, group: dbUser?.group ?? null },
  })
}

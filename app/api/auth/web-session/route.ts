import { NextResponse } from 'next/server'
import { forwardWebLogin } from '@/lib/server/webSessionGateway'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const result = await forwardWebLogin(body, {
    secret: process.env.CRM_WEB_CHANNEL_SECRET,
    backendUrl: process.env.BACKEND_URL,
  })
  return NextResponse.json(result.body, { status: result.status })
}

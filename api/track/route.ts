// Ingest endpoint — mount this file at a NEUTRAL path, e.g. app/api/e/route.ts
// ('track'/'funnel'/'analytics' in the URL get blocked by ad-blocker filter
// lists regardless of host — see README).
//
// Public by design; protection = rate limit + strict validation + length clamps.
// Always answers 200 on drops so bots can't detect the rate limit.

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/funnel/server/db'
import { rateLimitDb } from '@/lib/funnel/server/rate-limit'

// Keep in sync with FunnelName in client/constants.ts
const VALID_FUNNELS = ['signup', 'purchase']

function hashIp(ip: string): string {
  // Simple hash for privacy — not cryptographic, just anonymization so raw
  // IPs are never stored while abuse patterns still group together.
  let hash = 0
  for (let i = 0; i < ip.length; i++) {
    const char = ip.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash |= 0
  }
  return 'ip_' + Math.abs(hash).toString(36)
}

export async function POST(request: NextRequest) {
  try {
    // Rate limit: 60 events per IP per minute (generous for real browsing, blocks spam floods)
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const rl = await rateLimitDb(ip, 'funnel-track', { limit: 60, windowMs: 60_000 })
    if (!rl.success) {
      return NextResponse.json({ ok: true }, { status: 200 }) // silently drop; don't reveal rate limit
    }

    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    // Validate + length-clamp every field. Never trust the client.
    const session_id = typeof body.session_id === 'string' ? body.session_id.slice(0, 128) : null
    const visitor_id = typeof body.visitor_id === 'string' ? body.visitor_id.slice(0, 128) : null
    const funnel_name = typeof body.funnel_name === 'string' ? body.funnel_name : null
    const step_name = typeof body.step_name === 'string' ? body.step_name.slice(0, 128) : null
    const step_index = typeof body.step_index === 'number' ? body.step_index : null
    const context_slug = typeof body.context_slug === 'string' ? body.context_slug.slice(0, 128) : null
    const page_path = typeof body.page_path === 'string' ? body.page_path.slice(0, 1024) : null
    const referrer = typeof body.referrer === 'string' ? body.referrer.slice(0, 1024) : null
    const device_type = typeof body.device_type === 'string' ? body.device_type.slice(0, 32) : null
    const utm_source = typeof body.utm_source === 'string' ? body.utm_source.slice(0, 256) : null
    const utm_medium = typeof body.utm_medium === 'string' ? body.utm_medium.slice(0, 256) : null
    const utm_campaign = typeof body.utm_campaign === 'string' ? body.utm_campaign.slice(0, 256) : null
    const utm_term = typeof body.utm_term === 'string' ? body.utm_term.slice(0, 256) : null
    const utm_content = typeof body.utm_content === 'string' ? body.utm_content.slice(0, 256) : null

    if (!session_id || !visitor_id || !funnel_name || !step_name || step_index === null) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (!VALID_FUNNELS.includes(funnel_name)) {
      return NextResponse.json({ error: 'Invalid funnel name' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()

    await supabase.from('funnel_events').insert({
      session_id,
      visitor_id,
      funnel_name,
      step_name,
      step_index,
      context_slug,
      page_path,
      referrer,
      device_type,
      ip_hash: hashIp(ip),
      user_agent: (request.headers.get('user-agent') || '').slice(0, 512) || null,
      utm_source,
      utm_medium,
      utm_campaign,
      utm_term,
      utm_content,
    })

    return NextResponse.json({ ok: true }, { status: 200 })
  } catch {
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

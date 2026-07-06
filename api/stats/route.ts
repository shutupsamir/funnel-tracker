// Stats/aggregation endpoint — mount at e.g. app/api/funnel-stats/route.ts
// MUST be auth-protected: it exposes your traffic numbers.

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/funnel/server/db'

export async function GET(request: NextRequest) {
  // TODO(auth): replace with your app's auth check — session cookie,
  // bearer token, or protect the route in middleware. Example shape:
  //   const user = await getSessionUser(request)
  //   if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const authorized = false // <-- wire this up before deploying
  if (!authorized) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = request.nextUrl
  const funnel = searchParams.get('funnel') || 'signup'
  const dateFrom = searchParams.get('dateFrom') // 'YYYY-MM-DD'
  const dateTo = searchParams.get('dateTo')     // 'YYYY-MM-DD'
  const contextSlug = searchParams.get('context_slug')

  const supabase = getSupabaseAdmin()

  let query = supabase
    .from('funnel_events')
    .select('step_name, step_index, session_id, visitor_id, utm_source, device_type')
    .eq('funnel_name', funnel)
    .order('step_index', { ascending: true })

  if (dateFrom) {
    query = query.gte('created_at', dateFrom)
  }
  if (dateTo) {
    query = query.lte('created_at', dateTo + 'T23:59:59Z')
  }
  if (contextSlug) {
    query = query.eq('context_slug', contextSlug)
  }

  const { data: events, error } = await query

  if (error) {
    return NextResponse.json({ error: 'Failed to fetch funnel stats' }, { status: 500 })
  }

  // Aggregate per step: unique sessions/visitors, conversion vs step 0,
  // drop-off vs previous step. Done in JS since volumes are modest; at scale,
  // switch to the funnel_step_stats materialized view (sql/001).
  const stepMap = new Map<string, {
    step_name: string
    step_index: number
    sessions: Set<string>
    visitors: Set<string>
    total: number
  }>()

  const utmMap = new Map<string, number>()
  const deviceMap = new Map<string, number>()

  for (const event of events || []) {
    const key = `${event.step_index}:${event.step_name}`
    if (!stepMap.has(key)) {
      stepMap.set(key, {
        step_name: event.step_name,
        step_index: event.step_index,
        sessions: new Set(),
        visitors: new Set(),
        total: 0,
      })
    }
    const step = stepMap.get(key)!
    step.sessions.add(event.session_id)
    step.visitors.add(event.visitor_id)
    step.total++

    if (event.utm_source) {
      utmMap.set(event.utm_source, (utmMap.get(event.utm_source) || 0) + 1)
    }
    if (event.device_type) {
      deviceMap.set(event.device_type, (deviceMap.get(event.device_type) || 0) + 1)
    }
  }

  const steps = Array.from(stepMap.values())
    .sort((a, b) => a.step_index - b.step_index)
    .map((step, i, arr) => ({
      step_name: step.step_name,
      step_index: step.step_index,
      unique_sessions: step.sessions.size,
      unique_visitors: step.visitors.size,
      total_events: step.total,
      conversion_rate: i === 0 ? 100 : arr[0].sessions.size > 0
        ? Math.round((step.sessions.size / arr[0].sessions.size) * 10000) / 100
        : 0,
      dropoff_rate: i === 0 ? 0 : arr[i - 1].sessions.size > 0
        ? Math.round(((arr[i - 1].sessions.size - step.sessions.size) / arr[i - 1].sessions.size) * 10000) / 100
        : 0,
    }))

  const utm_breakdown = Array.from(utmMap.entries())
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count)

  const device_breakdown = Array.from(deviceMap.entries())
    .map(([device, count]) => ({ device, count }))
    .sort((a, b) => b.count - a.count)

  return NextResponse.json({
    funnel,
    steps,
    utm_breakdown,
    device_breakdown,
    total_sessions: steps[0]?.unique_sessions || 0,
  })
}

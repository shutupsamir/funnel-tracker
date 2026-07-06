/**
 * DB-backed sliding-window rate limiter.
 *
 * Serverless functions can't share an in-memory counter across instances,
 * so hits are recorded in the `rate_limit_hits` table (sql/002) and counted
 * per window. One INSERT + one COUNT per request — ~10-30ms.
 *
 * Usage:
 *   const result = await rateLimitDb(ip, 'funnel-track', { limit: 60, windowMs: 60_000 })
 *   if (!result.success) return 200-with-silent-drop
 *
 * FAILS OPEN: if the DB call throws (network hiccup, table missing), the
 * request is allowed through with `skipped: true`. A rate-limiter outage
 * should only ever cost you analytics accuracy, never a real customer.
 */

import { getSupabaseAdmin } from './db'

export interface RateLimitDbResult {
  success: boolean
  /** Requests remaining in the current window */
  remaining: number
  /** Seconds until the window resets */
  reset: number
  /** True if the DB check was skipped due to an error (fail-open) */
  skipped?: boolean
}

export async function rateLimitDb(
  ip: string,
  tier: string,
  options: { limit: number; windowMs: number }
): Promise<RateLimitDbResult> {
  const { limit, windowMs } = options
  const resetSeconds = Math.ceil(windowMs / 1000)

  try {
    const supabase = getSupabaseAdmin()
    const key = `${tier}:${ip}`
    const windowStart = new Date(Date.now() - windowMs).toISOString()

    // Insert this hit (the table's trigger auto-purges rows > 10 min old)
    const { error: insertError } = await supabase
      .from('rate_limit_hits')
      .insert({ key })

    if (insertError) {
      return { success: true, remaining: limit, reset: resetSeconds, skipped: true }
    }

    // Count hits in the current window (includes the row we just inserted)
    const { count, error: countError } = await supabase
      .from('rate_limit_hits')
      .select('*', { count: 'exact', head: true })
      .eq('key', key)
      .gte('hit_at', windowStart)

    if (countError) {
      return { success: true, remaining: limit, reset: resetSeconds, skipped: true }
    }

    const hits = count ?? 0
    const remaining = Math.max(0, limit - hits)
    const success = hits <= limit

    return { success, remaining, reset: resetSeconds }
  } catch {
    return { success: true, remaining: limit, reset: resetSeconds, skipped: true }
  }
}

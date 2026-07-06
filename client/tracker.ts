// Client-side funnel event emitter. No dependencies.
// - session id: session cookie (dies when the browser closes) → one "visit"
// - visitor id: 1-year cookie → return behavior
// - dedup: sessionStorage, so the same step fires at most once per session
// - transport: navigator.sendBeacon (survives page close), fetch keepalive fallback

import type { FunnelName } from './constants'

const SESSION_COOKIE = 'ft_sid'
const VISITOR_COOKIE = 'ft_vid'
const DEDUP_KEY = 'ft_funnel_dedup'

// The ingest endpoint. MUST be a neutral path — 'track'/'funnel'/'analytics'
// in the path get blocked by ad-blocker filter lists (EasyPrivacy/uBlock)
// regardless of host, silently dropping every event for those users.
const INGEST_ENDPOINT = '/api/e'

function generateId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

function setCookie(name: string, value: string, days: number) {
  const expires = new Date(Date.now() + days * 86400000).toUTCString()
  document.cookie = `${name}=${encodeURIComponent(value)};expires=${expires};path=/;SameSite=Lax`
}

function getSessionId(): string {
  let id = getCookie(SESSION_COOKIE)
  if (!id) {
    id = generateId()
    // Session cookie: expires when browser closes (no max-age/expires)
    document.cookie = `${SESSION_COOKIE}=${encodeURIComponent(id)};path=/;SameSite=Lax`
  }
  return id
}

function getVisitorId(): string {
  let id = getCookie(VISITOR_COOKIE)
  if (!id) {
    id = generateId()
    setCookie(VISITOR_COOKIE, id, 365)
  }
  return id
}

function getUtmParams(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  const params = new URLSearchParams(window.location.search)
  const utms: Record<string, string> = {}
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
    const val = params.get(key)
    if (val) utms[key] = val
  }
  return utms
}

function getDeviceType(): string {
  if (typeof window === 'undefined') return 'unknown'
  const width = window.innerWidth
  if (width < 768) return 'mobile'
  if (width < 1024) return 'tablet'
  return 'desktop'
}

function isDuplicate(funnelName: string, stepName: string, sessionId: string): boolean {
  try {
    const key = `${DEDUP_KEY}_${sessionId}`
    const seen = JSON.parse(sessionStorage.getItem(key) || '{}')
    const dedupKey = `${funnelName}:${stepName}`
    if (seen[dedupKey]) return true
    seen[dedupKey] = true
    sessionStorage.setItem(key, JSON.stringify(seen))
    return false
  } catch {
    return false
  }
}

export interface TrackFunnelOptions {
  funnelName: FunnelName
  stepName: string
  stepIndex: number
  /** Optional segment: which store/campaign/tenant this event belongs to */
  contextSlug?: string
}

export function trackFunnelStep(options: TrackFunnelOptions) {
  if (typeof window === 'undefined') return

  const sessionId = getSessionId()
  const visitorId = getVisitorId()

  if (isDuplicate(options.funnelName, options.stepName, sessionId)) return

  const utms = getUtmParams()

  const payload = {
    session_id: sessionId,
    visitor_id: visitorId,
    funnel_name: options.funnelName,
    step_name: options.stepName,
    step_index: options.stepIndex,
    context_slug: options.contextSlug || null,
    page_path: window.location.pathname,
    referrer: document.referrer || null,
    device_type: getDeviceType(),
    ...utms,
  }

  // sendBeacon is fire-and-forget and survives page navigation/close —
  // critical for the last step of a funnel.
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
  const sent = navigator.sendBeacon(INGEST_ENDPOINT, blob)

  // Fallback to fetch if sendBeacon fails
  if (!sent) {
    fetch(INGEST_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {})
  }
}

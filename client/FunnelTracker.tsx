'use client'

import { useEffect } from 'react'
import { trackFunnelStep } from './tracker'
import type { FunnelName } from './constants'

interface FunnelTrackerProps {
  funnelName: FunnelName
  stepName: string
  stepIndex: number
  contextSlug?: string
}

/**
 * Drop-in tracking component. Fires a funnel event on mount, renders nothing.
 * Usage: <FunnelTracker funnelName="signup" stepName="landing" stepIndex={0} />
 *
 * For event-driven steps (button clicks, form submits), call trackFunnelStep()
 * directly instead of mounting this.
 */
export function FunnelTracker({ funnelName, stepName, stepIndex, contextSlug }: FunnelTrackerProps) {
  useEffect(() => {
    trackFunnelStep({ funnelName, stepName, stepIndex, contextSlug })
  }, [funnelName, stepName, stepIndex, contextSlug])

  return null
}

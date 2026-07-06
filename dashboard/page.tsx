'use client'

// Funnel analytics dashboard — mount inside your admin area (must be behind auth).
// Uses plain Tailwind (dark palette) + lucide-react icons; restyle freely.
// Update the fetch URL if you mounted the stats route somewhere else.

import { useEffect, useState } from 'react'
import { BarChart3, TrendingDown, Users, Monitor, Smartphone, Tablet } from 'lucide-react'
import { FUNNEL_LABELS, STEP_LABELS } from '@/lib/funnel/constants'
import type { FunnelName } from '@/lib/funnel/constants'

interface StepStat {
  step_name: string
  step_index: number
  unique_sessions: number
  unique_visitors: number
  total_events: number
  conversion_rate: number
  dropoff_rate: number
}

interface FunnelStats {
  funnel: string
  steps: StepStat[]
  utm_breakdown: { source: string; count: number }[]
  device_breakdown: { device: string; count: number }[]
  total_sessions: number
}

const DATE_RANGES = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
]

const FUNNEL_OPTIONS: FunnelName[] = ['signup', 'purchase']

const DEVICE_ICONS: Record<string, typeof Monitor> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
}

export default function FunnelDashboard() {
  const [selectedFunnel, setSelectedFunnel] = useState<FunnelName>('signup')
  const [selectedRange, setSelectedRange] = useState(30)
  const [stats, setStats] = useState<FunnelStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchStats() {
      setLoading(true)
      const dateFrom = new Date(Date.now() - selectedRange * 86400000).toISOString().split('T')[0]
      const dateTo = new Date().toISOString().split('T')[0]

      const res = await fetch(
        `/api/funnel-stats?funnel=${selectedFunnel}&dateFrom=${dateFrom}&dateTo=${dateTo}`
      )
      if (res.ok) {
        setStats(await res.json())
      }
      setLoading(false)
    }
    fetchStats()
  }, [selectedFunnel, selectedRange])

  const maxSessions = stats?.steps[0]?.unique_sessions || 1

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-100">Funnels</h1>
          <p className="text-sm text-zinc-400 mt-1">Track visitor progression through your conversion funnels</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-8">
        <div className="flex bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
          {FUNNEL_OPTIONS.map((f) => (
            <button
              key={f}
              onClick={() => setSelectedFunnel(f)}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                selectedFunnel === f
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {FUNNEL_LABELS[f]}
            </button>
          ))}
        </div>

        <div className="flex bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
          {DATE_RANGES.map((r) => (
            <button
              key={r.days}
              onClick={() => setSelectedRange(r.days)}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                selectedRange === r.days
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-20 text-zinc-400">Loading funnel data...</div>
      ) : !stats || stats.steps.length === 0 ? (
        <div className="text-center py-20">
          <BarChart3 className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
          <p className="text-zinc-400">No funnel data yet. Events will appear here as visitors browse your site.</p>
        </div>
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <div className="flex items-center gap-2 text-zinc-400 text-sm mb-1">
                <Users className="w-4 h-4" />
                Total Sessions
              </div>
              <div className="text-3xl font-semibold text-zinc-100">{stats.total_sessions.toLocaleString()}</div>
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <div className="flex items-center gap-2 text-zinc-400 text-sm mb-1">
                <BarChart3 className="w-4 h-4" />
                Steps Tracked
              </div>
              <div className="text-3xl font-semibold text-zinc-100">{stats.steps.length}</div>
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <div className="flex items-center gap-2 text-zinc-400 text-sm mb-1">
                <TrendingDown className="w-4 h-4" />
                End-to-End Rate
              </div>
              <div className="text-3xl font-semibold text-zinc-100">
                {stats.steps.length > 1
                  ? `${stats.steps[stats.steps.length - 1].conversion_rate}%`
                  : '—'}
              </div>
            </div>
          </div>

          {/* Funnel Chart */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 mb-8">
            <h2 className="text-lg font-semibold text-zinc-100 mb-6">Step-by-Step Conversion</h2>
            <div className="space-y-4">
              {stats.steps.map((step, i) => (
                <div key={step.step_name} className="flex items-center gap-4">
                  <div className="w-32 shrink-0 text-right">
                    <div className="text-sm font-medium text-zinc-100">
                      {STEP_LABELS[step.step_name] || step.step_name}
                    </div>
                    <div className="text-xs text-zinc-500">{step.unique_sessions.toLocaleString()} sessions</div>
                  </div>
                  <div className="flex-1 relative">
                    <div className="h-8 bg-zinc-950 rounded-lg overflow-hidden">
                      <div
                        className="h-full rounded-lg transition-all duration-500"
                        style={{
                          width: `${(step.unique_sessions / maxSessions) * 100}%`,
                          backgroundColor: `rgba(59, 130, 246, ${1 - i * 0.12})`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="w-20 shrink-0 text-right">
                    <div className="text-sm font-semibold text-zinc-100">{step.conversion_rate}%</div>
                    {step.dropoff_rate > 0 && (
                      <div className="text-xs text-red-400">-{step.dropoff_rate}%</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Breakdown Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* UTM Sources */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-zinc-100 mb-4">UTM Sources</h3>
              {stats.utm_breakdown.length === 0 ? (
                <p className="text-sm text-zinc-500">No UTM data yet</p>
              ) : (
                <div className="space-y-3">
                  {stats.utm_breakdown.slice(0, 8).map((utm) => (
                    <div key={utm.source} className="flex items-center justify-between">
                      <span className="text-sm text-zinc-100">{utm.source}</span>
                      <span className="text-sm font-medium text-zinc-400">{utm.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Devices */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-zinc-100 mb-4">Devices</h3>
              {stats.device_breakdown.length === 0 ? (
                <p className="text-sm text-zinc-500">No device data yet</p>
              ) : (
                <div className="space-y-3">
                  {stats.device_breakdown.map((d) => {
                    const Icon = DEVICE_ICONS[d.device] || Monitor
                    return (
                      <div key={d.device} className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4 text-zinc-400" />
                          <span className="text-sm text-zinc-100 capitalize">{d.device}</span>
                        </div>
                        <span className="text-sm font-medium text-zinc-400">{d.count}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

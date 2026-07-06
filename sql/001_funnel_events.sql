-- Funnel tracking: anonymous visitor progression through named funnels.
-- One row per (session, funnel, step) event. Raw events are kept so new
-- questions can be asked later; the materialized view is a cheap daily rollup.

CREATE TABLE IF NOT EXISTS funnel_events (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  session_id    TEXT NOT NULL,          -- one browser visit (session cookie)
  visitor_id    TEXT NOT NULL,          -- one person-ish (1-year cookie)
  funnel_name   TEXT NOT NULL,          -- e.g. 'signup', 'purchase'
  step_name     TEXT NOT NULL,          -- e.g. 'landing', 'add_to_cart'
  step_index    INTEGER NOT NULL DEFAULT 0,
  context_slug  TEXT,                   -- optional segment (store, campaign, tenant)
  page_path     TEXT,
  referrer      TEXT,
  utm_source    TEXT,
  utm_medium    TEXT,
  utm_campaign  TEXT,
  utm_term      TEXT,
  utm_content   TEXT,
  device_type   TEXT,                   -- mobile / tablet / desktop
  ip_hash       TEXT,                   -- hashed, never the raw IP
  user_agent    TEXT
);

-- Indexes for the common query patterns
CREATE INDEX idx_funnel_events_created ON funnel_events (created_at);
CREATE INDEX idx_funnel_events_funnel  ON funnel_events (funnel_name, step_index);
CREATE INDEX idx_funnel_events_session ON funnel_events (session_id);
CREATE INDEX idx_funnel_events_visitor ON funnel_events (visitor_id);
CREATE INDEX idx_funnel_events_context ON funnel_events (context_slug) WHERE context_slug IS NOT NULL;
CREATE INDEX idx_funnel_events_utm     ON funnel_events (utm_source) WHERE utm_source IS NOT NULL;

-- Optional: pre-aggregated daily step counts for fast dashboard queries once
-- the raw table gets big. Refresh on a cron:
--   REFRESH MATERIALIZED VIEW CONCURRENTLY funnel_step_stats;
CREATE MATERIALIZED VIEW funnel_step_stats AS
SELECT
  date_trunc('day', created_at)::date AS day,
  funnel_name,
  step_name,
  step_index,
  context_slug,
  utm_source,
  device_type,
  COUNT(DISTINCT session_id) AS unique_sessions,
  COUNT(DISTINCT visitor_id) AS unique_visitors,
  COUNT(*) AS total_events
FROM funnel_events
GROUP BY 1, 2, 3, 4, 5, 6, 7;

CREATE UNIQUE INDEX idx_funnel_step_stats_pk
  ON funnel_step_stats (day, funnel_name, step_index, COALESCE(context_slug, ''), COALESCE(utm_source, ''), COALESCE(device_type, ''));

-- Supabase RLS (skip this block on plain Postgres): inserts happen via the
-- service-role key server-side, reads only for authenticated users.
ALTER TABLE funnel_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anonymous inserts" ON funnel_events
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow authenticated reads" ON funnel_events
  FOR SELECT USING (auth.role() = 'authenticated');

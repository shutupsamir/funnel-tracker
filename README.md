# Funnel Tracker

A small, self-contained funnel analytics system: anonymous visitors are tracked
through named funnel steps (landing → product → cart → purchase), events land in
one Postgres table, and a dashboard shows step-by-step conversion, drop-off,
UTM sources, and device breakdown.

No third-party analytics, no external SaaS. ~600 lines total.

Built for **Next.js (App Router) + Supabase/Postgres**, but the pieces are
plain enough to port to any stack — see "Porting to another backend" at the bottom.

---

## How it's piped

```
 Browser (any page)
 ┌──────────────────────────────────────────────┐
 │ <FunnelTracker funnelName="purchase"         │   drop-in React component,
 │   stepName="add_to_cart" stepIndex={2} />    │   renders nothing
 └──────────────────┬───────────────────────────┘
                    │ on mount → trackFunnelStep()
                    ▼
 client/tracker.ts
   • session id  (session cookie, dies with browser)
   • visitor id  (1-year cookie)
   • dedup       (sessionStorage — same step fires once per session)
   • grabs UTM params, referrer, device type
   • navigator.sendBeacon → POST /api/e   (fetch keepalive fallback)
                    │
                    ▼
 api/track (mounted at the NEUTRAL path /api/e — see note below)
   • rate limit: 60 events / IP / minute (DB-backed, survives serverless)
   • validates + length-clamps every field
   • hashes the IP (anonymized, never stored raw)
   • INSERT into funnel_events
                    │
                    ▼
 Postgres: funnel_events  (one row per step event)
                    │
                    ▼
 api/stats (auth-protected GET)
   • pulls events for one funnel + date range
   • aggregates: unique sessions/visitors per step,
     conversion % vs step 0, drop-off % vs previous step,
     UTM + device breakdowns
                    │
                    ▼
 dashboard/page.tsx  — funnel bar chart + breakdown cards
```

### ⚠️ The ad-blocker trick (important)

The ingest endpoint must NOT live at a path containing `track`, `funnel`,
`analytics`, `collect`, `beacon`, etc. Ad-blocker filter lists
(EasyPrivacy / uBlock) block those paths **regardless of host**, so anyone
with a blocker extension silently drops every event — often 20-40% of
desktop traffic. Mount the route at something neutral like `/api/e` or
`/api/fs`. The client in this package posts to `/api/e`.

---

## Files

| File | What it is |
|---|---|
| `sql/001_funnel_events.sql` | Events table + indexes + daily rollup materialized view |
| `sql/002_rate_limit_hits.sql` | Table backing the cross-instance rate limiter |
| `client/constants.ts` | **Your funnel definitions** — edit this first |
| `client/tracker.ts` | Cookie/session/dedup/beacon logic (no dependencies) |
| `client/FunnelTracker.tsx` | Drop-in `<FunnelTracker />` React component |
| `server/db.ts` | Supabase admin client (service-role key, server only) |
| `server/rate-limit.ts` | Sliding-window DB rate limiter (fails open) |
| `api/track/route.ts` | Ingest endpoint → mount at `app/api/e/route.ts` |
| `api/stats/route.ts` | Aggregation endpoint → mount at `app/api/funnel-stats/route.ts` |
| `dashboard/page.tsx` | Dashboard UI (plain Tailwind, lucide-react icons) |

---

## Install (Next.js + Supabase)

1. **Run the SQL** — both files in `sql/` against your Postgres/Supabase db.

2. **Copy files into your app:**
   ```
   client/*            → lib/funnel/
   server/*            → lib/funnel/server/
   api/track/route.ts  → app/api/e/route.ts          ← neutral path!
   api/stats/route.ts  → app/api/funnel-stats/route.ts
   dashboard/page.tsx  → app/(admin)/funnels/page.tsx
   ```
   Fix the import paths at the top of each file to match where you put them.

3. **Env vars** (server only — never expose the service key to the client):
   ```
   SUPABASE_URL=...
   SUPABASE_SERVICE_ROLE_KEY=...
   ```

4. **Protect the stats endpoint.** `api/stats/route.ts` has a marked
   `TODO(auth)` block — wire in whatever auth your app uses (session check,
   bearer token, middleware). The ingest endpoint stays public by design;
   the rate limiter and validation are its protection.

5. **Define your funnels** in `client/constants.ts`, then drop trackers on pages:
   ```tsx
   // app/page.tsx
   <FunnelTracker funnelName="signup" stepName="landing" stepIndex={0} />

   // for event-driven steps (button clicks, form submits), call directly:
   trackFunnelStep({ funnelName: 'purchase', stepName: 'checkout_start', stepIndex: 3 })
   ```

That's the whole loop: page renders → beacon fires → row inserted → dashboard reads.

---

## Design decisions worth keeping

- **sendBeacon, not fetch** — survives page navigation/close, so the final
  step of a funnel (the one that matters most) doesn't get lost.
- **Session-scoped dedup client-side** — a user refreshing the landing page
  10× counts once. Server stays dumb and fast.
- **Sessions vs visitors** — session cookie (browser lifetime) measures one
  visit; visitor cookie (1 year) measures return behavior. Conversion math
  uses sessions.
- **IP is hashed before storage** — you get abuse-grouping without holding PII.
- **Rate limiter fails open** — a DB hiccup should never block a real
  customer; it only ever drops analytics, and drops them silently (returns
  200 so bots can't detect the limit).
- **Aggregation in the API, raw events in the DB** — keep raw rows so you can
  ask new questions later; the materialized view exists if the table gets big
  and you want cheap dashboard reads (refresh it on a cron).

## Porting to another backend

The contract is tiny. Any backend that accepts this POST body and inserts a
row satisfies the client:

```json
POST /api/e
{
  "session_id": "abc123", "visitor_id": "def456",
  "funnel_name": "purchase", "step_name": "add_to_cart", "step_index": 2,
  "page_path": "/product/42", "referrer": "https://google.com",
  "device_type": "mobile",
  "utm_source": "instagram", "utm_medium": null, "utm_campaign": null,
  "utm_term": null, "utm_content": null,
  "context_slug": null
}
```

Rules to preserve: clamp string lengths, validate `funnel_name` against an
allowlist, hash the IP, rate-limit per IP, always return 200 on drops.
The stats endpoint is just a GROUP BY over `funnel_events` — implement it in
whatever language, or point a BI tool at the table directly.

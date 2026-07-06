-- Backing table for the cross-instance rate limiter (server/rate-limit.ts).
-- Serverless functions can't hold an in-memory counter across instances,
-- so hits are recorded here and counted per sliding window.

CREATE TABLE IF NOT EXISTS rate_limit_hits (
  id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key    TEXT NOT NULL,                       -- '<tier>:<ip>'
  hit_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_rate_limit_hits_key_time ON rate_limit_hits (key, hit_at);

-- Self-cleaning: every insert purges rows older than 10 minutes so the
-- table never grows. (Windows used are <= 1 minute, so 10 min is safe.)
CREATE OR REPLACE FUNCTION purge_old_rate_limit_hits() RETURNS trigger AS $$
BEGIN
  DELETE FROM rate_limit_hits WHERE hit_at < now() - interval '10 minutes';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_purge_rate_limit_hits
  AFTER INSERT ON rate_limit_hits
  FOR EACH STATEMENT
  EXECUTE FUNCTION purge_old_rate_limit_hits();

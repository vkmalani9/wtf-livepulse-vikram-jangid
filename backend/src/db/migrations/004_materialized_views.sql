-- ---------------------------------------------------------------------------------------------
-- 004_materialized_views.sql — peak-hours heatmap.
--
-- Pre-aggregates the last seven days of check-ins by gym, weekday and hour, so the heatmap
-- (benchmark Q4) reads at most 7 x 24 rows per gym instead of grouping thousands of visits on
-- every request. EXTRACT runs in the database timezone (Asia/Kolkata), so hours are local gym
-- hours; DOW follows PostgreSQL: 0 = Sunday … 6 = Saturday.
--
-- The view is created empty here and first populated when the seed completes. The scheduler
-- then refreshes it CONCURRENTLY every 15 minutes, which the unique index makes possible and
-- which never blocks readers.
-- ---------------------------------------------------------------------------------------------

CREATE MATERIALIZED VIEW gym_hourly_stats AS
  SELECT
    gym_id,
    EXTRACT(DOW FROM checked_in)::INTEGER  AS day_of_week,
    EXTRACT(HOUR FROM checked_in)::INTEGER AS hour_of_day,
    COUNT(*)                               AS checkin_count
  FROM checkins
  WHERE checked_in >= NOW() - INTERVAL '7 days'
  GROUP BY gym_id, day_of_week, hour_of_day
WITH NO DATA;

CREATE UNIQUE INDEX uq_gym_hourly_stats ON gym_hourly_stats (gym_id, day_of_week, hour_of_day);

GRANT SELECT ON gym_hourly_stats TO livepulse_app;

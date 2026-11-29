-- Autovacuum thresholds for the tables on the live read path.
--
-- Live occupancy, today's revenue and the feed are served by index-only scans. Those stay
-- index-only only while the visibility map is current; every checkout updates a check-in row
-- and clears the map for its page, after which each scan must also read the table. With the
-- default scale factor of 20 %, autovacuum on a ~260k-row check-in table would wait for about
-- 52k changed rows. These settings trigger it after roughly 1 % change (or 1,000 inserts),
-- which keeps the visibility map fresh during simulator activity at negligible cost.
--
-- Check-out updates touch only a few pages, and VACUUM skips index cleanup when dead rows
-- span under 2 % of pages; skipped pages are never marked all-visible. On `checkins` exactly
-- those pages hold the open sessions, so index cleanup is always performed.

ALTER TABLE checkins SET (
  autovacuum_vacuum_scale_factor = 0.01,
  autovacuum_vacuum_threshold = 500,
  autovacuum_vacuum_insert_scale_factor = 0.01,
  autovacuum_vacuum_insert_threshold = 1000,
  autovacuum_analyze_scale_factor = 0.02,
  vacuum_index_cleanup = on
);

ALTER TABLE payments SET (
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_vacuum_insert_scale_factor = 0.02,
  autovacuum_analyze_scale_factor = 0.05
);

ALTER TABLE activity_events SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_vacuum_insert_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.05
);

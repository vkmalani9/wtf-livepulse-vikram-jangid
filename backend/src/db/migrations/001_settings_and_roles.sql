-- ---------------------------------------------------------------------------------------------
-- 001_settings_and_roles.sql — role-level guardrails for the application login.
--
-- Client pools already set these values, but pinning them on the role means any connection made
-- as livepulse_app (psql sessions, future services, misconfigured clients) inherits the same
-- limits: a runaway query or an abandoned transaction cannot hold locks indefinitely.
-- ---------------------------------------------------------------------------------------------

ALTER ROLE livepulse_app SET statement_timeout = '2s';
ALTER ROLE livepulse_app SET idle_in_transaction_session_timeout = '10s';
ALTER ROLE livepulse_app SET lock_timeout = '1s';
ALTER ROLE livepulse_app SET search_path = public;
ALTER ROLE livepulse_app SET timezone = 'Asia/Kolkata';

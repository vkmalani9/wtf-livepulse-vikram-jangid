#!/bin/sh
# ---------------------------------------------------------------------------------------------
# 000_roles.sh — database roles, test database and session defaults.
#
# Runs once, on first initialisation of the data volume, before the numbered SQL migrations.
#
# Creates:
#   livepulse_app        Least-privilege login used by the request path, realtime gateway and
#                        jobs. It can read and write domain rows but cannot run DDL or DELETE;
#                        destructive maintenance goes through owner-defined functions.
#   wtf_livepulse_test   Isolated database for integration tests, so test fixtures never touch
#                        the seeded demo data.
#
# Sets the business timezone (Asia/Kolkata) as each database default, so CURRENT_DATE,
# EXTRACT(DOW/HOUR) and the hourly materialized view use local gym time.
#
# The application password arrives through APP_DB_PASSWORD and is passed to psql as a variable,
# so it never appears in this file or in shell history. Docker sources this script when the
# executable bit is absent, so it avoids `set -u` to keep the entrypoint's own shell intact.
# ---------------------------------------------------------------------------------------------
set -e

if [ -z "${APP_DB_PASSWORD:-}" ]; then
  echo "APP_DB_PASSWORD must be set to create the livepulse_app role" >&2
  exit 1
fi

TEST_DB="${POSTGRES_DB}_test"

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  -v app_password="$APP_DB_PASSWORD" \
  -v main_db="$POSTGRES_DB" \
  -v test_db="$TEST_DB" <<'EOSQL'
CREATE ROLE livepulse_app LOGIN PASSWORD :'app_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

CREATE DATABASE :"test_db";

ALTER DATABASE :"main_db" SET timezone TO 'Asia/Kolkata';
ALTER DATABASE :"test_db" SET timezone TO 'Asia/Kolkata';
EOSQL

for database in "$POSTGRES_DB" "$TEST_DB"; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$database" <<'EOSQL'
-- Default privileges apply to every object the owner creates later, including tables added by
-- future migrations, so grants never drift from the schema.
GRANT USAGE ON SCHEMA public TO livepulse_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO livepulse_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO livepulse_app;
EOSQL
done

echo "Database roles ready: livepulse_app, test database ${TEST_DB}"

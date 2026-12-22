#!/usr/bin/env bash
# Restore a backup made by backup-db.sh into a NEW, EMPTY database (never over the live one).
#   TARGET_DATABASE_URL=postgres://.../quickerrand_restore AGE_IDENTITY=~/.age/qe-backup.key scripts/restore-db.sh <file>
# The target database must exist and be empty; the script creates the postgis extension first.
set -euo pipefail

FILE="${1:?usage: restore-db.sh <backup file>}"
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL to an empty database}"

if [ -f "$FILE.sha256" ]; then sha256sum -c "$FILE.sha256"; fi

count="$(psql "$TARGET_DATABASE_URL" -Atc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name <> 'spatial_ref_sys'")"
[ "$count" = "0" ] || { echo "target database is not empty ($count tables); refusing" >&2; exit 1; }

psql "$TARGET_DATABASE_URL" -v ON_ERROR_STOP=1 -c "create extension if not exists postgis" -c "create extension if not exists pgcrypto" >/dev/null

restore() { pg_restore --no-owner --no-privileges --exit-on-error --dbname "$TARGET_DATABASE_URL" "$@"; }
case "$FILE" in
  *.age)
    : "${AGE_IDENTITY:?set AGE_IDENTITY to the age private key file}"
    age -d -i "$AGE_IDENTITY" "$FILE" | restore
    ;;
  *) restore "$FILE" ;;
esac

echo "restored into target; row counts:"
psql "$TARGET_DATABASE_URL" -Atc "select 'migrations', count(*) from migrations union all select 'accounts', count(*) from accounts union all select 'orders', count(*) from orders union all select 'journal_postings', count(*) from journal_postings" 2>/dev/null || true

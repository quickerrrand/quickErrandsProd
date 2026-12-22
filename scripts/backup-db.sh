#!/usr/bin/env bash
# Encrypted logical backup of the QuickErrand Postgres database.
#   DATABASE_URL=postgres://... BACKUP_AGE_RECIPIENT=age1... scripts/backup-db.sh [backup-dir]
# Env:
#   DATABASE_URL           connection string (or PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE)
#   BACKUP_AGE_RECIPIENT   age public key; the private key is kept OFF the DB host (see backup-restore.md)
#   BACKUP_RETENTION_DAYS  local retention, default 14 (object-storage lifecycle handles long-term copies)
#   ALLOW_UNENCRYPTED=1    only for local drills; production backups must be encrypted
set -euo pipefail

DIR="${1:-${BACKUP_DIR:-./backups}}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$DIR"
umask 077

conn=()
[ -n "${DATABASE_URL:-}" ] && conn=(--dbname "$DATABASE_URL")

if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null || { echo "age not installed" >&2; exit 1; }
  OUT="$DIR/quickerrand-$STAMP.dump.age"
  pg_dump --format=custom --no-owner --no-privileges "${conn[@]}" | age -r "$BACKUP_AGE_RECIPIENT" -o "$OUT"
elif [ "${ALLOW_UNENCRYPTED:-0}" = "1" ]; then
  OUT="$DIR/quickerrand-$STAMP.dump"
  pg_dump --format=custom --no-owner --no-privileges "${conn[@]}" --file "$OUT"
else
  echo "Refusing to write an unencrypted backup: set BACKUP_AGE_RECIPIENT (or ALLOW_UNENCRYPTED=1 for a local drill)" >&2
  exit 1
fi

# A dump that cannot be listed is not a backup.
[ -s "$OUT" ] || { echo "backup is empty" >&2; exit 1; }
sha256sum "$OUT" > "$OUT.sha256"
echo "backup written: $OUT ($(du -h "$OUT" | cut -f1))"

find "$DIR" -maxdepth 1 -name 'quickerrand-*.dump*' -mtime "+$RETENTION_DAYS" -print -delete

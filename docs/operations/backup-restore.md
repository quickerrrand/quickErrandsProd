# Backups and restore drill (checklist O6; launch gate 27)

Two layers:

1. **Provider snapshots + point-in-time recovery** on the managed Postgres (enable PITR, ≥ 7 days). This is the
   primary recovery path for "undo the last hour".
2. **Independent encrypted logical dumps** with `scripts/backup-db.sh`, copied to a different provider/account
   (e.g. an R2 bucket with object lock). This survives losing the database provider or account.

## Logical backups

```bash
# Once: create the backup key pair OFF the DB host; store the private key in the password manager (2 people).
age-keygen -o qe-backup.key            # prints the public key: age1...

# Daily (cron / scheduled job on a host with pg_dump 16 + age):
DATABASE_URL='postgres://backup_user:...@host:5432/quickerrand?sslmode=verify-full' \
BACKUP_AGE_RECIPIENT=age1... BACKUP_RETENTION_DAYS=14 \
  scripts/backup-db.sh /var/backups/quickerrand
# then upload the *.dump.age and *.sha256 files to off-site storage (rclone/aws s3 cp); keep 35 daily + 12 monthly.
```

- `pg_dump --format=custom --no-owner --no-privileges`, streamed straight into `age` (no plaintext on disk).
- The script refuses to write an unencrypted dump unless `ALLOW_UNENCRYPTED=1` (local drills only).
- Writes a `.sha256` next to each dump; deletes local dumps older than `BACKUP_RETENTION_DAYS`.
- Use a read-only database role for backups. Dumps contain personal data (NDPA): access is limited to the two key
  holders, and retention follows the data-retention schedule (launch gate 5).

## Restore

```bash
createdb quickerrand_restore      # NEW empty database (never restore over the live one)
TARGET_DATABASE_URL=postgres://.../quickerrand_restore AGE_IDENTITY=qe-backup.key \
  scripts/restore-db.sh quickerrand-<stamp>.dump.age
```

The script checks the sha256, refuses a non-empty target, creates `postgis`/`pgcrypto`, restores with
`--exit-on-error`, and prints row counts. To cut over: stop api/worker, point `DATABASE_URL` at the restored DB,
start, check `/health/ready`, run the Paystack reconciliation for the gap since the dump.

## Restore drill (quarterly, and before launch)

1. Restore the latest off-site dump into a scratch database with the steps above; time it.
2. Compare row counts of `accounts`, `orders`, `payment_attempts`, `journal_postings` with production at dump time.
3. Start an API container against the restored DB; `/health/ready` must be `ready`.
4. Record date, dump age, duration, counts and the operator below.

| Date | Source | Result | Duration | Operator |
|---|---|---|---|---|
| 2026-12-22 | Local drill: `qe_o_drill` (all 14 migrations then, dev seed) → age-encrypted custom dump (144 KB) → `qe_o_restore` | **Pass**: checksum OK; migrations 14/14, accounts 4/4, vendors 6/6, catalog_items 15/15; PostGIS present. Refused a second restore into the now non-empty DB, and refused an unencrypted backup without `ALLOW_UNENCRYPTED=1` | ~1 s | agent O (automated) |

The production drill (real managed DB, off-site copy, timed cut-over) is still **open** and is what closes gate 27.

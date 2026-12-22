# Launch readiness

This checklist is for a controlled QuickErrand release. It does not approve a payment provider, legal arrangement, or gas operations. Hard business/legal gates are tracked in [launch-gates.md](launch-gates.md).

## Before a release

1. Use a clean checkout and install with `pnpm install --frozen-lockfile`.
2. Set production values in the deployment secret store, never in the repository. At minimum configure `NODE_ENV=production`, `DATABASE_URL` (or the `DB_*` values), `REDIS_URL` (or the `REDIS_*` values), `JWT_SECRET`, `CORS_ORIGIN`, storage credentials, and the public web API/WebSocket URLs.
3. Give `CORS_ORIGIN` the exact deployed web origins, comma-separated. Do not use a wildcard with credentialed browser sessions.
4. Confirm the production database has a verified backup or provider snapshot and record its restore procedure before changing schema.
5. Review `docs/DECISIONS.md` for unresolved provider, settlement, and regulatory approvals.

## Database release sequence

1. Take and verify a PostgreSQL backup (for example, a provider snapshot or `pg_dump`) before migration.
2. Check discovered migrations without changing data:

   ```powershell
   pnpm --filter @quickerrand/api typeorm migration:show
   ```

3. Apply migrations once, from the release artifact:

   ```powershell
   pnpm --filter @quickerrand/api migration:run
   ```

4. If rollback is required, stop writes, restore the verified backup when data safety requires it, then use the matching TypeORM `migration:revert` only after assessing dependent data. Do not use schema rollback as a substitute for restoring production records.

## Service gates

- **Pharmacy:** out of scope (not offered, including OTC) pending PCN/NAFDAC counsel review; order creation rejects it server-side.
- **Cooking gas:** disabled unless `ENABLE_GAS_SERVICE=true`; even then only a runner with approved, evidenced, unexpired gas eligibility can receive a gas job. Station and runner safety procedures must be approved before activating any gas delivery arrangement.
- **Payments and settlements:** payment-provider selection, capture/refund behavior, and payout settlement remain approval gates. Internal ledger records do not prove funds are held or settled.

## Deploy and verify

1. Deploy the API, worker, and web artifact using the same commit SHA that passed CI.
2. Start required infrastructure. Local development uses `docker compose up -d postgres redis`; production must use managed equivalents or separately monitored services.
3. Verify the API health endpoint:

   ```text
   GET /api/v1/health
   ```

   It must report healthy database and Redis dependencies before traffic is enabled.

4. Confirm the API has the intended CORS origins, the web application points to the intended `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`, and browser sign-in/refresh works from the deployed domain.
5. Run a controlled smoke flow with non-production payment credentials only: browse as guest, sign in, create an allowed order request, confirm vendor status handling, verify a runner offer is restricted to an eligible runner, and verify support-ticket visibility is user-scoped.
6. Check logs and dashboards for API errors, failed queue jobs, failed notifications, database/Redis health, and unexpected authentication failures. Keep audit logs available to operations staff.

## CI and dependency recovery

The GitHub Actions quality workflow installs from `pnpm-lock.yaml`, runs migrations against a CI-only Postgres, then typechecks, lints (web), tests and builds both apps, audits production dependencies, scans for secrets and fails if build output is tracked. It contains only CI-local database credentials.

If local Vitest or typechecking fails before test collection because optional/native packages are missing, remove no source files and restore dependencies from the lockfile:

```powershell
pnpm install --frozen-lockfile
```

Then rerun the relevant root command, such as `pnpm test:api`, `pnpm typecheck:api`, `pnpm test:web`, or `pnpm typecheck:web`. Do not mark a release verified until those commands run successfully in a clean environment.

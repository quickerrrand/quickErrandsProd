# Staging environment (checklist O2, O3)

Staging mirrors production: same images, same compose/k8s topology, same `NODE_ENV=production`
(so production boot checks, error-detail hiding and JSON logs are exercised), Paystack **test** keys.
Every release goes to staging first (`Deploy` workflow → `staging`), passes the checks below, then production
with the same commit sha.

## Managed services

| Service | Requirement |
|---|---|
| Postgres | 16.x with **PostGIS 3.4+** and `pgcrypto` available (`CREATE EXTENSION postgis` must succeed for the app user or be pre-created), TLS on, daily automated snapshots + PITR, separate instance from production |
| Redis | 7.x, password/ACL on, TLS if offered, `maxmemory-policy noeviction` (locks, throttler and queues must not be evicted) |
| Object storage | separate R2 buckets (`quickerrand-staging-public`, `-private`) and ImageKit folder |

## Environment (`deploy/api.env` on the staging host)

Start from `apps/api/.env.production.example`. Staging-specific values:

```
NODE_ENV=production
DATABASE_URL=postgres://<user>:<password>@<host>:5432/quickerrand_staging
DB_SSL=true
DB_SSL_CA=<provider CA bundle, PEM; newlines may be written as \n>
REDIS_URL=rediss://:<password>@<host>:6379        # or REDIS_HOST/REDIS_PORT/REDIS_PASSWORD
JWT_SECRET=<openssl rand -hex 32, different from production>
WEB_APP_URL=https://staging.<domain>
CORS_ORIGIN=https://staging.<domain>
TRUST_PROXY_HOPS=1                                 # = number of proxies in front of the API
PAYSTACK_SECRET_KEY=sk_test_...                    # TEST keys only on staging
PAYSTACK_PUBLIC_KEY=pk_test_...
PAYSTACK_WEBHOOK_SECRET=<same as test secret key unless Paystack gives a separate one>
ENABLE_PAYMENT_SIMULATION=false
ENABLE_PAYOUTS=false
ENABLE_GAS_SERVICE=false
SENTRY_DSN=<staging project DSN>
SENTRY_ENVIRONMENT=staging
OPS_TOKEN=<openssl rand -hex 32>
LOG_FORMAT=json
VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY               # staging pair from scripts/generate-vapid-keys.ts
TERMII_API_KEY / TERMII_SENDER_ID, R2_*, IMAGEKIT_*  # staging credentials
```

Web image variables (GitHub Environment `staging` → variables): `NEXT_PUBLIC_API_URL=https://api.staging.<domain>/api/v1`,
`NEXT_PUBLIC_WS_URL=https://api.staging.<domain>`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_IMAGEKIT_*`,
`NEXT_PUBLIC_SENTRY_DSN`.

Paystack dashboard (test mode): webhook URL `https://api.staging.<domain>/api/v1/payments/webhook`, callback
`https://staging.<domain>/checkout/...` as configured by the web app.

## Release checks on staging (each release)

1. `GET /api/v1/health/ready` → 200 `ready`, `pendingMigrations: 0`.
2. `node scripts/smoke/paystack.ts --email <you> --webhook-url https://api.staging.<domain>/api/v1/payments/webhook`
   with the test keys → all PASS; then pay with a Paystack test card in the browser and see the order confirm.
3. Buyer → vendor → runner happy path with PINs; one refund (vendor reject).
4. `GET /api/v1/health/ops` (X-Ops-Token) → all counters 0.
5. Sentry staging project shows the release and no new unresolved errors.

# QuickErrand Handover

## Current status

QuickErrand has a Next.js frontend and NestJS backend foundation with Buyer, Runner, Vendor, and Super Admin experiences. The UI is substantially implemented, including welcome, authentication, vendor dashboards, checkout, order tracking, runner onboarding, notifications, and admin workflows.

## Recently completed

- Shared centered orbital QuickErrand logo for Welcome, Login, and Sign Up.
- Static complete rings with independently rotating outer and inner delivery dots.
- Guest browsing restrictions and protected buyer areas.
- Vendor catalog improvements, runner onboarding, profile/settings, order tracking, and vendor switching.
- API CORS hardening, authenticated WebSocket tracking access, CI workflow, and launch-readiness documentation.

## Local startup

```powershell
cd C:\project\quickErrand
pnpm install --frozen-lockfile
docker compose up -d postgres redis
pnpm --filter @quickerrand/api migration:run
pnpm seed:api
pnpm dev:api
pnpm dev:web
```

- Web: `http://localhost:3000`
- API health: `http://localhost:4000/api/v1/health`

## Current local blocker

The dependency installation is incomplete or locked locally. This caused missing packages such as `@types/express`, `react/jsx-runtime`, and `delayed-stream`.

Stop active API and web terminals, then run:

```powershell
pnpm install --frozen-lockfile
```

Restart the API and web applications afterward.

## Not production-ready yet

Before a public launch:

1. Pass clean install, typecheck, lint, test, and production builds.
2. Verify a complete Buyer → Vendor → Runner → Delivery flow.
3. Configure managed PostgreSQL/PostGIS, Redis, workers, backups, monitoring, HTTPS, secrets, storage, and strict CORS.
4. Approve and integrate payment, refunds, payouts, reconciliation, SMS/email/push, and production storage.
5. Complete privacy, terms, campus operations, vendor/runner verification, support, and incident procedures.
6. Keep Pharmacy regulated orders and Cooking Gas delivery disabled until compliance and safety approvals are complete.

## Recommended release

Run a controlled closed-campus beta first with Food, Groceries, Send Package, and Custom Errand. Enable Pharmacy and Gas only after their explicit approval gates are completed.

## Supporting documentation

- [Launch readiness](operations/launch-readiness.md)
- [Architecture and product decisions](DECISIONS.md)
- [Development roadmap](operations/roadmap.md)

# QuickErrand Handover

## Current status

See [STATUS.md](STATUS.md). In short: pre-launch, backend partially implemented, payments untested in production, payouts not built.

## Local startup

From the repository root (any OS):

```bash
pnpm install --frozen-lockfile
docker compose up -d postgres redis
pnpm --filter @quickerrand/api migration:run
pnpm seed:api
pnpm dev:api
pnpm dev:web
```

- Web: `http://localhost:3000`
- API health: `http://localhost:4000/api/v1/health`

If packages such as `@types/express` or `react/jsx-runtime` are reported missing, stop running dev servers and re-run `pnpm install --frozen-lockfile`.

## Before any public launch

Work through [launch gates](operations/launch-gates.md) and [launch readiness](operations/launch-readiness.md). Recommended first release: a controlled closed beta on ABU Samaru with Food, Groceries, Send Package and Custom Errand. Cooking Gas stays disabled until its gate passes; Pharmacy is out of scope.

## Supporting documentation

- [Decisions](DECISIONS.md) · [Roadmap](operations/roadmap.md) · [Testing](TESTING_STRATEGY.md)

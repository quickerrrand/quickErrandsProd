# QuickErrand

QuickErrand is a campus marketplace and task-fulfillment platform, piloting at Ahmadu Bello University (ABU), Samaru, Zaria. The repository contains a NestJS API (`apps/api`), a Next.js web app (`apps/web`), product/architecture documentation and an HTML mockup (`mockup/`, reference only).

**Status:** pre-launch; backend partially implemented; payments integration exists but is untested in production. See **[docs/STATUS.md](docs/STATUS.md)** — the single source for what is built — and the [launch gates](docs/operations/launch-gates.md).

## Product scope

Six services are planned. Food & Drinks, Groceries & Shops, Send Package and Custom Errand are intended for the first launch. Cooking Gas Refill is hard-gated (disabled until compliance/safety gates pass). Laundry is later. Pharmacy is out of scope. See [MVP scope](docs/product/mvp-scope.md).

## Local development

```bash
pnpm install --frozen-lockfile
cp apps/api/.env.example apps/api/.env      # local-only values
cp apps/web/.env.example apps/web/.env.local
docker compose up -d postgres redis         # Postgres+PostGIS on 127.0.0.1:5433, Redis on 127.0.0.1:6379
pnpm --filter @quickerrand/api migration:run
pnpm seed:api
pnpm dev:api    # http://localhost:4000/api/v1/health
pnpm dev:web    # http://localhost:3000
```

Tests: see [TESTING_STRATEGY.md](docs/TESTING_STRATEGY.md#running-tests-locally).

## Documentation map

- [Status](docs/STATUS.md), [launch gates](docs/operations/launch-gates.md), [roadmap](docs/operations/roadmap.md)
- [Product scope](docs/product/mvp-scope.md), [user flows](docs/product/user-flows.md), [business model](docs/product/business-model.md)
- [Architecture](docs/architecture/architecture-baseline.md), [order workflows](docs/architecture/order-workflows.md), [database](docs/architecture/database-design.md), [API](docs/architecture/api-design.md)
- [Decisions](docs/DECISIONS.md) and [ADRs](docs/adr/README.md), [security](docs/SECURITY.md), [testing](docs/TESTING_STRATEGY.md)
- [Design system](docs/design/design-system.md), [development standards](docs/development/standards.md), [contributor instructions](AGENTS.md)
- [Master blueprint](QuickErrand_Master_Product_Blueprint.md) (historical; newer decisions take precedence)

Do not treat illustrative examples, seed fees or acceptance targets as approved tariffs or guarantees.

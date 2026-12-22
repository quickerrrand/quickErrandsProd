# Deployment (checklist O1)

Provider-neutral: three containers from two images, plus **managed** Postgres 16 + PostGIS and Redis 7.
Any host that runs OCI images works (a VM with Docker Compose, a container platform, or Kubernetes).

| Process | Image | Command | Health |
|---|---|---|---|
| API | `quickerrand-api` (`apps/api/Dockerfile`) | `node dist/main.js` (default) | `GET /api/v1/health/live` (liveness), `/health/ready` (readiness) |
| Worker | same image | `node dist/worker.js` | no HTTP; restart on exit. Run **exactly one** replica until the outbox/sweepers are proven safe with more |
| Migrate (release step) | same image | `node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js` | exits 0 |
| Web | `quickerrand-web-<env>` (`apps/web/Dockerfile`, Next standalone) | `node apps/web/server.js` | `GET /` < 500 |

Images run as the non-root `node` user, files are root-owned, and the compose example adds a read-only root
filesystem and `no-new-privileges`.

## Build

```bash
docker build -f apps/api/Dockerfile --build-arg APP_VERSION=$(git rev-parse HEAD) -t quickerrand-api .
docker build -f apps/web/Dockerfile \
  --build-arg NEXT_PUBLIC_API_URL=https://api.<domain>/api/v1 --build-arg NEXT_PUBLIC_WS_URL=https://api.<domain> \
  --build-arg NEXT_PUBLIC_VAPID_PUBLIC_KEY=... --build-arg NEXT_PUBLIC_SENTRY_DSN=... -t quickerrand-web .
```

`NEXT_PUBLIC_*` values are baked into the browser bundle, so **staging and production need separate web images**.
Behind a TLS-intercepting proxy, pass `--secret id=extra_ca,src=<ca.pem>` (never baked into the image).

## Release (every deploy)

`.github/workflows/deploy.yml` (manual, `workflow_dispatch`) builds `:<git sha>` images, pushes them to GHCR,
waits for the GitHub Environment's required reviewers, then runs `deploy/release.sh` on the host over SSH:

1. `docker compose pull`
2. **migrations once** in a one-off `migrate` container (`--profile release`); a failure stops the release
3. `docker compose up -d api worker web`
4. wait for `/api/v1/health/ready` (returns 503 while any shipped migration is unapplied, DB or Redis is down)

One-time host setup: Docker + Compose plugin; `docker login ghcr.io` with a read-only package token; copy
`docker-compose.prod.yml`; create `deploy/api.env` (mode 600) from `apps/api/.env.production.example`, filled
from the secret store; put a TLS reverse proxy / load balancer in front of `127.0.0.1:4000` (API, including
WebSocket upgrade for `/socket.io`) and `127.0.0.1:3000` (web). Set `TRUST_PROXY_HOPS` to the number of proxies.

GitHub Environment settings (`staging`, `production`): required reviewers (production: founder + one engineer);
secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`; variables `DEPLOY_PATH` and the
`NEXT_PUBLIC_*` values listed at the top of the workflow. **Placeholders:** the target host, user and path are
not chosen yet; the workflow fails fast until they are set.

For Kubernetes: same images; a `Job` for migrate (run before the rollout), `Deployment`s for api (readiness probe
`/api/v1/health/ready`, liveness `/health/live`), worker (replicas: 1) and web; env from a `Secret`.

## Rollback

Migrations are additive (AGENTS.md), so roll back by re-running the release with the previous image tags:
`API_IMAGE=…:<previous sha> WEB_IMAGE=…:<previous sha> deploy/release.sh` (the migrate step is a no-op).
Never run `migration:revert` in production without a reviewed plan and a fresh backup.

## Verified locally (22 Dec 2026)

- `docker build` of both images succeeded (API 732 MB, web 417 MB).
- API container: migrate ran 15 migrations on an empty PostGIS DB; `/health/ready` → `ready`, `pendingMigrations: 0`;
  JSON logs with request ids; container health `healthy`; user `node`. Worker container started its schedulers.
- Web container served `/login` (200) and `/` (307 to welcome).

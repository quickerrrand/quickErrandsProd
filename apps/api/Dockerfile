# syntax=docker/dockerfile:1.7
# Optional build secret "extra_ca" (PEM) is only for builders behind a TLS-intercepting proxy:
#   docker build --secret id=extra_ca,src=/path/ca.pem ...  (never baked into the image)
# QuickErrand API + worker image. Build from the repo root:
#   docker build -f apps/api/Dockerfile -t quickerrand-api .
# One image, three commands (see docs/operations/deployment.md):
#   api      node dist/main.js            (default CMD)
#   worker   node dist/worker.js
#   migrate  node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base
RUN --mount=type=secret,id=extra_ca,required=false \
    NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca npm install -g pnpm@12.3.4 && npm cache clean --force
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/

FROM base AS build
RUN --mount=type=secret,id=extra_ca,required=false \
    NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca pnpm install --frozen-lockfile --filter @quickerrand/api
COPY apps/api apps/api
RUN --mount=type=secret,id=extra_ca,required=false \
    NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca pnpm --filter @quickerrand/api build

FROM base AS prod-deps
RUN --mount=type=secret,id=extra_ca,required=false \
    NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca pnpm install --frozen-lockfile --prod --filter @quickerrand/api

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    LOG_FORMAT=json \
    PORT=4000
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
WORKDIR /app
# pnpm's relative symlinks need the same root/apps/api layout as in the build stage.
COPY --from=prod-deps --chown=root:root /repo/node_modules ./node_modules
COPY --from=prod-deps --chown=root:root /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=build --chown=root:root /repo/apps/api/dist ./apps/api/dist
COPY --chown=root:root apps/api/package.json ./apps/api/
WORKDIR /app/apps/api
# Files stay root-owned and read-only to the runtime user.
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

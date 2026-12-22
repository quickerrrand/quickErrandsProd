# Go-live external setup runbook (checklist O7–O11)

Do these in order for **staging first**, then production. Tick each box in the release ticket. Secrets go into the
host secret store / `deploy/api.env` only; never into the repo, chat or tickets.

## 1. Domain, HTTPS, CORS, proxy (O11)

- [ ] DNS: `app.<domain>` → web, `api.<domain>` → API (or one origin with `/api/v1` routed to the API).
- [ ] TLS certificates (auto-renewing) on the load balancer / reverse proxy; HTTP → HTTPS redirect; HSTS.
- [ ] Proxy forwards WebSocket upgrades for `/socket.io` to the API and sets `X-Forwarded-For` and `X-Request-Id`.
- [ ] `WEB_APP_URL=https://app.<domain>` (must be https in production; the API refuses to boot otherwise).
- [ ] `CORS_ORIGIN=https://app.<domain>` (exact origins, comma-separated, no wildcard).
- [ ] `TRUST_PROXY_HOPS` = number of proxies between the client and the API (1 for a single LB). Wrong values break
      rate limiting (all users share one IP) or let clients spoof their IP.
- [ ] Check: login from the web app sets the refresh cookie (`Secure`, correct domain) and survives a page reload.

## 2. Production secrets (O7; launch gate 26)

- [ ] Fill `deploy/api.env` from `apps/api/.env.production.example`: DB (+ `DB_SSL=true`, `DB_SSL_CA`), Redis
      password, `JWT_SECRET` (`openssl rand -hex 32`), R2, ImageKit, Termii, VAPID, Paystack, `OPS_TOKEN`,
      `SENTRY_DSN`. `ENABLE_PAYMENT_SIMULATION=false`, `ENABLE_PAYOUTS=false` until ADR-0007 is approved.
- [ ] Boot the API: it exits with a list of anything missing.

## 3. Paystack (O8)

- [ ] Business verified, settlement bank set, **live** keys issued.
- [ ] Dashboard → Settings → API Keys & Webhooks: webhook URL `https://api.<domain>/api/v1/payments/webhook`
      (staging uses test mode with the staging URL).
- [ ] Keys into the secret store: `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_WEBHOOK_SECRET`.
- [ ] `node scripts/smoke/paystack.ts --email <you> --webhook-url https://api.<domain>/api/v1/payments/webhook`
      (test keys on staging; `--allow-live` on production: initialize only, nothing is charged). All PASS.
- [ ] End-to-end on staging with test card, bank transfer and USSD; then one real low-value card order on
      production and a refund of it; confirm the ledger and the Paystack dashboard agree.

## 4. Termii SMS (O9)

- [ ] Sender ID (`TERMII_SENDER_ID`) registered and **approved** for OTP traffic; DND route ("dnd" channel)
      requested — the API sends on `generic`, which DND-registered numbers do not receive.
- [ ] `node scripts/smoke/termii.ts --to 234XXXXXXXXXX` for one consenting number on each of MTN, Airtel, Glo,
      9mobile (and `--channel dnd` for a DND number). Record delivery time per carrier; > 30 s is a launch risk.
- [ ] Low-balance alert set in the Termii dashboard.

## 5. Web push (O10)

- [ ] `node scripts/generate-vapid-keys.ts` once per environment → `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (API)
      and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (web build variable). Rotating them invalidates all subscriptions.
- [ ] `VAPID_SUBJECT=mailto:<monitored ops address>`.
- [ ] Subscribe a test device (Android Chrome; iOS Safari 16.4+ as an installed PWA), copy its row from
      `push_subscriptions` to `sub.json`, run `node scripts/smoke/push.ts --subscription sub.json`, confirm it
      shows with the screen locked.

## 6. Observability and backups

- [ ] Sentry projects for api/worker and web; DSNs set; trigger a test error on staging and see it scrubbed.
- [ ] Uptime/alert rules from [monitoring.md](monitoring.md) configured with the on-call owner.
- [ ] Daily encrypted backups running and a restore drill recorded in [backup-restore.md](backup-restore.md).

## 7. First production release

- [ ] Run the **Deploy** workflow for `production` with the commit that passed staging; reviewers approve.
- [ ] `/health/ready` 200, `/health/ops` all zeros, Sentry quiet for 30 minutes.
- [ ] Rollback plan known: re-run the release with the previous image tags ([deployment.md](deployment.md)).

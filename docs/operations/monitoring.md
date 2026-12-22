# Monitoring and alerting (checklist O4, O5; launch gate 28)

## Signals the app provides

| Signal | Where | Notes |
|---|---|---|
| Liveness | `GET /api/v1/health/live` | process up; no dependency checks |
| Readiness | `GET /api/v1/health/ready` | 503 when DB/Redis down **or** a shipped migration is unapplied |
| Legacy health | `GET /api/v1/health` | 503 when DB/Redis down |
| Ops counters | `GET /api/v1/health/ops` with header `X-Ops-Token: $OPS_TOKEN` (or a SUPER_ADMIN JWT) | JSON below |
| Errors | Sentry (API `service=api`, worker `service=worker`, web) when `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` set | events are scrubbed: no cookies, bodies, auth headers, query strings; phones/emails masked |
| Logs | stdout/stderr, one JSON object per line (`LOG_FORMAT=json`, default in production) | fields `time, level, service, context, requestId, msg`; `X-Request-Id` echoed to clients and honoured from the load balancer |

`/health/ops` response: `outboxFailed`, `outboxPendingOver5m`, `jobsSearchingOver10m`,
`webhookSignatureFailuresLastHour` (Redis counter, `null` if Redis is down), `reconciliationOpen`
(`null` until the reconciliation table exists).

Log redaction (`apps/api/src/common/logging/redact.ts`): keys like password/pin/otp/code/token/secret/
authorization/cookie/signature/account number are replaced; phone and email values masked; `lat`/`lng`
rounded to 2 decimals (~1 km). Do not log whole request bodies anyway.

## Alert rules

Use any uptime/metrics tool (UptimeRobot/Better Stack/Grafana/Datadog…): poll the endpoints every minute,
alert on the JSON fields, and route Sentry issue alerts to the same channel.

| # | Alert | Condition | Severity | Who |
|---|---|---|---|---|
| A1 | API down | `/health/ready` non-200 for 2 consecutive checks (2 min) | page | on-call engineer |
| A2 | Web down | `GET /` ≥ 500 or timeout for 2 min | page | on-call engineer |
| A3 | Outbox failures | `outboxFailed > 0` | page in business hours, else next morning | on-call engineer |
| A4 | Outbox backlog | `outboxPendingOver5m > 20` for 5 min (worker stalled) | page | on-call engineer |
| A5 | Stuck dispatch | `jobsSearchingOver10m > 0` | notify | ops lead (reassign in admin dispatch) |
| A6 | Webhook forgery/misconfig | `webhookSignatureFailuresLastHour ≥ 5` | page | on-call engineer + founder (possible secret mismatch or attack) |
| A7 | Money mismatch | `reconciliationOpen > 0` | notify, same day | finance owner + engineer |
| A8 | 5xx rate | Sentry: > 10 new error events in 5 min, or any new issue in payments/ledger | page | on-call engineer |
| A9 | TLS expiry | certificate < 14 days | notify | engineer |
| A10 | Backups | no new backup object in 26 h (bucket listing / backup job exit code) | page | engineer |

Paging owner and hours are decision **D8** (support/on-call staffing). Until it is made, all alerts go to the
founder and the lead engineer by email + phone push.

## Wiring still needed

- `recordWebhookVerificationFailure(redis)` (`apps/api/src/modules/health/ops-counters.ts`) must be called where
  Paystack signature verification fails (`PaymentsService.handleWebhook`); until then A6 always reads 0.
- Ship container stdout to a log store with ≥ 30-day retention and access limited to engineers.

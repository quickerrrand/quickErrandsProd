import * as Sentry from "@sentry/node";
import { redact, redactString } from "./redact";

let enabled = false;

/** Initialise Sentry for the API or worker. No-op unless SENTRY_DSN is set. Call before Nest bootstraps. */
export function initSentry(serverName: "api" | "worker"): void {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn || enabled) return;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
    release: process.env.APP_VERSION,
    serverName,
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false, databaseQueryData: false, stackFrameVariables: false },
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0),
    beforeSend: scrubEvent,
    beforeBreadcrumb: (crumb) => ({ ...crumb, message: crumb.message && redactString(crumb.message), data: crumb.data && (redact(crumb.data) as Record<string, unknown>) }),
  });
  enabled = true;
}

/** Strips request bodies, cookies, auth headers, user identity and PII from an event before it leaves the process. */
export function scrubEvent<T extends Sentry.ErrorEvent>(event: T): T {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.headers) event.request.headers = redact(event.request.headers) as Record<string, string>;
    if (event.request.query_string) event.request.query_string = "[REDACTED]";
  }
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  if (event.message) event.message = redactString(event.message);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = redactString(ex.value);
  if (event.extra) event.extra = redact(event.extra) as Record<string, unknown>;
  if (event.contexts) event.contexts = redact(event.contexts) as typeof event.contexts;
  return event;
}

export function captureError(error: unknown, context?: Record<string, unknown>): void {
  if (!enabled) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}

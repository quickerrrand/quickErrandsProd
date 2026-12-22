import type { BrowserOptions, ErrorEvent } from "@sentry/nextjs";

const EMAIL_RE = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const PHONE_RE = /(?:\+?234|0)[789][01]\d{8}\b/g;
const TOKEN_RE = /(Bearer\s+)[A-Za-z0-9._~+/=-]+|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/gi;

export function scrubText(value: string): string {
  return value.replace(TOKEN_RE, "[REDACTED]").replace(EMAIL_RE, "$1***@$2").replace(PHONE_RE, (m) => `${m.slice(0, 4)}****${m.slice(-2)}`);
}

/** beforeSend for web Sentry: no cookies, bodies, query strings, headers or user identity beyond an id. */
export function scrubWebEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    delete event.request.headers;
    delete event.request.query_string;
    if (event.request.url) event.request.url = event.request.url.split("?")[0];
  }
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubText(ex.value);
  for (const crumb of event.breadcrumbs ?? []) {
    if (crumb.message) crumb.message = scrubText(crumb.message);
    if (crumb.data?.url && typeof crumb.data.url === "string") crumb.data.url = crumb.data.url.split("?")[0];
  }
  return event;
}

export const sentryBaseOptions: BrowserOptions = {
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
  tracesSampleRate: 0,
  dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
  beforeSend: scrubWebEvent,
};

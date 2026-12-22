import * as Sentry from "@sentry/nextjs";
import { sentryBaseOptions } from "./sentry.scrub";

/** Server/edge error reporting. No-op unless SENTRY_DSN or NEXT_PUBLIC_SENTRY_DSN is set. */
export function register() {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({ ...sentryBaseOptions, dsn });
}

export const onRequestError = Sentry.captureRequestError;

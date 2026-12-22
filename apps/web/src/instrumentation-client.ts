import * as Sentry from "@sentry/nextjs";
import { sentryBaseOptions } from "./sentry.scrub";

// Browser error reporting; NEXT_PUBLIC_SENTRY_DSN is inlined at build time. No-op when unset.
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({ ...sentryBaseOptions, dsn: process.env.NEXT_PUBLIC_SENTRY_DSN });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

import { ApiError } from "./api-client";

/**
 * User-facing message for a failed request, chosen by HTTP status / error code (never by matching text).
 * `overrides` maps a status or code to screen-specific copy.
 */
export function apiErrorMessage(
  error: unknown,
  overrides: Partial<Record<number | string, string>> = {},
  fallback = "Something went wrong. Please try again.",
): string {
  if (!(error instanceof ApiError)) return "We couldn’t reach QuickErrand. Check your connection and try again.";
  const specific = overrides[error.code] ?? overrides[error.status];
  if (specific) return specific;
  if (error.status === 400 || error.status === 422) return error.message || fallback;
  if (error.status === 401) return "Your session has ended. Please log in again.";
  if (error.status === 403) return "You don’t have access to do that.";
  if (error.status === 404) return "We couldn’t find that.";
  if (error.status === 409) return error.message || fallback;
  if (error.status === 429) return "Too many attempts. Please wait a moment and try again.";
  return fallback;
}

const LOCAL_DEVELOPMENT_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

export function parseAllowedOrigins(
  configuredOrigins: string | undefined,
  nodeEnv = process.env.NODE_ENV || "development",
): string[] {
  const configured = (configuredOrigins || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (nodeEnv === "production") {
    if (configured.length === 0) {
      throw new Error("CORS_ORIGIN must list one or more HTTPS frontend origins in production");
    }
    if (configured.includes("*")) {
      throw new Error("CORS_ORIGIN must not include '*' when credentials are enabled");
    }
    for (const origin of configured) {
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        throw new Error("CORS_ORIGIN must contain valid HTTPS origins in production");
      }
      if (parsed.protocol !== "https:" || parsed.origin !== origin) {
        throw new Error("CORS_ORIGIN must contain exact HTTPS origins in production");
      }
    }
    return configured;
  }

  return Array.from(new Set([...LOCAL_DEVELOPMENT_ORIGINS, ...configured.filter((origin) => origin !== "*")]));
}

export type CorsOriginValidator = (
  origin: string | undefined,
  callback: (error: Error | null, allow?: boolean) => void,
) => void;

export function createCorsOriginValidator(allowedOrigins: string[]): CorsOriginValidator {
  return (origin, callback) => {
    // Non-browser clients such as health probes do not send an Origin header.
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("Origin is not allowed by CORS"));
  };
}

export function getRuntimeAllowedOrigins(): string[] {
  return parseAllowedOrigins(process.env.CORS_ORIGIN, process.env.NODE_ENV);
}

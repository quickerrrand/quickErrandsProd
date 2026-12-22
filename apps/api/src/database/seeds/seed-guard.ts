const LOCAL_DB_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "postgres"]);

/** Seeds insert demo accounts with known passwords: refuse anything but a local development database. */
export function assertSafeSeedTarget(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing to seed: NODE_ENV=production");
  }
  let host = env.DB_HOST || "localhost";
  if (env.DATABASE_URL) {
    try {
      host = new URL(env.DATABASE_URL).hostname;
    } catch {
      throw new Error("Refusing to seed: DATABASE_URL is not a valid URL");
    }
  }
  if (!LOCAL_DB_HOSTS.has(host)) {
    throw new Error(`Refusing to seed: database host "${host}" is not a local development host`);
  }
}

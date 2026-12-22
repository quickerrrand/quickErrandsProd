import { describe, it, expect } from "vitest";
import { validateConfig, PRODUCTION_REQUIRED_SECRETS } from "../src/config/env.validation";
import { parseDurationSeconds } from "../src/config/duration";
import { assertSafeSeedTarget } from "../src/database/seeds/seed-guard";
import { normalizeNigerianPhone } from "../src/common/phone";
import { databaseSsl } from "../src/database/tls";

describe("Environment Configuration Validation", () => {
  it("should successfully validate complete environment configuration", () => {
    const validEnv = {
      NODE_ENV: "test",
      PORT: 4000,
      DB_HOST: "localhost",
      DB_PORT: 5432,
      DB_USER: "postgres",
      DB_PASSWORD: "postgres",
      DB_NAME: "quickerrand",
      REDIS_HOST: "localhost",
      REDIS_PORT: 6379,
      JWT_SECRET: "super-secret-key-that-is-at-least-32-chars-long",
      JWT_EXPIRES_IN: "15m",
      REFRESH_TOKEN_EXPIRES_IN: "7d",
      S3_ENDPOINT: "http://localhost:9000",
      S3_REGION: "auto",
      S3_ACCESS_KEY: "minioadmin",
      S3_SECRET_KEY: "minioadmin",
      S3_PUBLIC_BUCKET: "quickerrand-public",
      S3_PRIVATE_BUCKET: "quickerrand-private",
      CDN_BASE_URL: "http://localhost:9000/quickerrand-public",
    };

    const validated = validateConfig(validEnv);
    expect(validated.PORT).toBe(4000);
    expect(validated.DB_NAME).toBe("quickerrand");
    expect(validated.NODE_ENV).toBe("test");
  });

  it("should throw error if required database or jwt secrets are missing", () => {
    const invalidEnv = {
      NODE_ENV: "production",
      // Missing DB_PASSWORD, JWT_SECRET
    };

    expect(() => validateConfig(invalidEnv)).toThrow();
  });

  const prodBase = () => ({
    NODE_ENV: "production",
    DB_PASSWORD: "p",
    JWT_SECRET: "super-secret-key-that-is-at-least-32-chars-long",
    CORS_ORIGIN: "https://app.quickerrand.ng",
    WEB_APP_URL: "https://app.quickerrand.ng",
    ...Object.fromEntries(PRODUCTION_REQUIRED_SECRETS.map((k) => [k, `real-${k}`])),
  });

  it("boots in production only with every provider secret set", () => {
    expect(() => validateConfig(prodBase())).not.toThrow();
    for (const key of PRODUCTION_REQUIRED_SECRETS) {
      const env: Record<string, unknown> = prodBase();
      delete env[key];
      expect(() => validateConfig(env)).toThrow(key);
    }
  });

  it("refuses payment simulation and wildcard CORS in production", () => {
    expect(() => validateConfig({ ...prodBase(), ENABLE_PAYMENT_SIMULATION: "true" })).toThrow("ENABLE_PAYMENT_SIMULATION");
    expect(() => validateConfig({ ...prodBase(), CORS_ORIGIN: "*" })).toThrow();
  });

  it("parses feature flags strictly ('false' stays false)", () => {
    const cfg = validateConfig({ DB_PASSWORD: "p", JWT_SECRET: "super-secret-key-that-is-at-least-32-chars-long", ENABLE_GAS_SERVICE: "false", ENABLE_PAYMENT_SIMULATION: "true" });
    expect(cfg.ENABLE_GAS_SERVICE).toBe(false);
    expect(cfg.ENABLE_PAYMENT_SIMULATION).toBe(true);
    expect(cfg.DB_PORT).toBe(5432);
  });

  it("validates token lifetimes", () => {
    expect(parseDurationSeconds("15m")).toBe(900);
    expect(parseDurationSeconds("7d")).toBe(604800);
    expect(() => validateConfig({ DB_PASSWORD: "p", JWT_SECRET: "super-secret-key-that-is-at-least-32-chars-long", JWT_EXPIRES_IN: "soon" })).toThrow();
  });
});

describe("seed guard", () => {
  it("refuses production and remote databases", () => {
    expect(() => assertSafeSeedTarget({ NODE_ENV: "production" } as any)).toThrow();
    expect(() => assertSafeSeedTarget({ DB_HOST: "db.prod.internal" } as any)).toThrow();
    expect(() => assertSafeSeedTarget({ DATABASE_URL: "postgres://u:p@rds.amazonaws.com/db" } as any)).toThrow();
    expect(() => assertSafeSeedTarget({ DB_HOST: "localhost" } as any)).not.toThrow();
    expect(() => assertSafeSeedTarget({ DATABASE_URL: "postgres://u:p@postgres:5432/db" } as any)).not.toThrow();
  });
});

describe("normalizeNigerianPhone", () => {
  it("normalises local and international forms to E.164", () => {
    for (const input of ["08031234567", "+2348031234567", "2348031234567", "0803 123 4567", "8031234567"]) {
      expect(normalizeNigerianPhone(input)).toBe("+2348031234567");
    }
    for (const bad of ["12345", "+14155550100", "0603123456", "abc"]) expect(normalizeNigerianPhone(bad)).toBeNull();
  });
});

describe("database TLS", () => {
  it("verifies certificates whenever SSL is on", () => {
    expect(databaseSsl(undefined, undefined)).toBe(false);
    expect(databaseSsl("true", undefined)).toEqual({ rejectUnauthorized: true });
    expect(databaseSsl("true", "-----BEGIN CERTIFICATE-----\\nabc")).toEqual({ rejectUnauthorized: true, ca: "-----BEGIN CERTIFICATE-----\nabc" });
  });
});

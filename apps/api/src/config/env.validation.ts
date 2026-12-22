import { plainToInstance } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsEnum,
  IsInt,
  Min,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
  validateSync,
} from "class-validator";
import { parseDurationSeconds } from "./duration";
import { parseAllowedOrigins } from "./cors.policy";

export enum Environment {
  Development = "development",
  Production = "production",
  Test = "test",
}

export class EnvironmentVariables {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @IsOptional()
  PORT: number = 4000;

  @IsString()
  @IsOptional()
  DATABASE_URL?: string;

  @IsString()
  @IsOptional()
  DB_SSL?: string;

  @IsString()
  @IsOptional()
  DB_HOST: string = "localhost";

  @IsNumber()
  @IsOptional()
  DB_PORT: number = 5432;

  @IsString()
  @IsOptional()
  DB_USER: string = "postgres";

  @IsString()
  DB_PASSWORD!: string;

  @IsString()
  @IsOptional()
  DB_NAME: string = "quickerrand";

  @IsString()
  @IsOptional()
  REDIS_URL?: string;

  @IsString()
  @IsOptional()
  REDIS_PASSWORD?: string;

  @IsString()
  @IsOptional()
  REDIS_HOST: string = "localhost";

  @IsNumber()
  @IsOptional()
  REDIS_PORT: number = 6379;

  @IsString()
  @MinLength(32, { message: "JWT_SECRET must be at least 32 characters long" })
  JWT_SECRET!: string;

  @IsString()
  @IsOptional()
  JWT_EXPIRES_IN: string = "15m";

  @IsString()
  @IsOptional()
  REFRESH_TOKEN_EXPIRES_IN: string = "7d";

  // Cloudflare R2 (S3-compatible) storage; these are the variables StorageService reads.
  @IsString()
  @IsOptional()
  R2_ACCOUNT_ID?: string;

  @IsString()
  @IsOptional()
  R2_ACCESS_KEY_ID?: string;

  @IsString()
  @IsOptional()
  R2_SECRET_ACCESS_KEY?: string;

  @IsString()
  @IsOptional()
  R2_BUCKET_PUBLIC: string = "quickerrand-public";

  @IsString()
  @IsOptional()
  R2_BUCKET_PRIVATE: string = "quickerrand-private";

  @IsString()
  @IsOptional()
  R2_PUBLIC_DOMAIN: string = "https://cdn.quickerrand.app";

  @IsString()
  @IsOptional()
  IMAGEKIT_PUBLIC_KEY?: string;

  @IsString()
  @IsOptional()
  IMAGEKIT_PRIVATE_KEY?: string;

  @IsString()
  @IsOptional()
  IMAGEKIT_URL_ENDPOINT: string = "https://ik.imagekit.io/quickerrand";

  @IsString()
  @IsOptional()
  PAYSTACK_SECRET_KEY?: string;

  @IsString()
  @IsOptional()
  PAYSTACK_PUBLIC_KEY?: string;

  @IsString()
  @IsOptional()
  PAYSTACK_WEBHOOK_SECRET?: string;

  @IsString()
  @IsOptional()
  PAYSTACK_BASE_URL: string = "https://api.paystack.co";

  @IsString()
  @IsOptional()
  VAPID_PUBLIC_KEY?: string;

  @IsString()
  @IsOptional()
  VAPID_PRIVATE_KEY?: string;

  @IsString()
  @IsOptional()
  VAPID_SUBJECT: string = "mailto:ops@quickerrand.ng";

  @IsString()
  @IsOptional()
  TERMII_API_KEY?: string;

  @IsString()
  @IsOptional()
  TERMII_SENDER_ID: string = "QuickErrand";

  @IsString()
  @IsOptional()
  TERMII_BASE_URL: string = "https://api.ng.termii.com";

  @IsBoolean()
  @IsOptional()
  ENABLE_PAYMENT_SIMULATION: boolean = false;

  @IsBoolean()
  @IsOptional()
  ENABLE_GAS_SERVICE: boolean = false;

  @IsBoolean()
  @IsOptional()
  ENABLE_SWAGGER: boolean = false;

  @IsString()
  @IsOptional()
  WEB_APP_URL: string = "http://localhost:3000";

  @IsInt()
  @Min(0)
  @IsOptional()
  TRUST_PROXY_HOPS: number = 1;

  @IsString()
  @IsOptional()
  DB_SSL_CA?: string;

  @IsString()
  @IsOptional()
  CORS_ORIGIN?: string;

  // Money (agent P). Paystack transfers stay off until ADR-0007 is approved by the owner.
  @IsBoolean()
  @IsOptional()
  ENABLE_PAYOUTS: boolean = false;

  @IsInt()
  @Min(0)
  @IsOptional()
  PAYOUT_HOLD_HOURS_NEW_RUNNER: number = 72;

  @IsInt()
  @Min(0)
  @IsOptional()
  PAYOUT_MIN_KOBO: number = 100_000;

  // Pending owner decision D7: does a full refund after delivery take back recognised runner earnings?
  @IsBoolean()
  @IsOptional()
  REFUND_REVERSES_RUNNER_EARNINGS: boolean = true;

  @IsInt()
  @Min(1)
  @IsOptional()
  RECONCILIATION_LOOKBACK_DAYS: number = 3;

  @IsIn(["none", "resend"])
  @IsOptional()
  EMAIL_PROVIDER: "none" | "resend" = "none";

  @IsString()
  @IsOptional()
  RESEND_API_KEY?: string;

  @IsString()
  @IsOptional()
  EMAIL_FROM?: string;

  // Observability (agent O): Sentry is off unless a DSN is set; JSON logs by default in production.
  @IsString()
  @IsOptional()
  SENTRY_DSN?: string;

  @IsIn(["pretty", "json"])
  @IsOptional()
  LOG_FORMAT?: "pretty" | "json";

  // Shared secret for GET /health/ops from the monitoring system (header X-Ops-Token).
  @IsString()
  @MinLength(32, { message: "OPS_TOKEN must be at least 32 characters long" })
  @IsOptional()
  OPS_TOKEN?: string;
}

/** Secrets that must be explicitly configured in production; there are no safe defaults. */
export const PRODUCTION_REQUIRED_SECRETS = [
  "PAYSTACK_SECRET_KEY",
  "PAYSTACK_WEBHOOK_SECRET",
  "IMAGEKIT_PRIVATE_KEY",
  "IMAGEKIT_PUBLIC_KEY",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "TERMII_API_KEY",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
] as const;

const BOOLEAN_KEYS = ["ENABLE_PAYMENT_SIMULATION", "ENABLE_GAS_SERVICE", "ENABLE_SWAGGER", "ENABLE_PAYOUTS", "REFUND_REVERSES_RUNNER_EARNINGS"] as const;

export function validateConfig(config: Record<string, unknown>): EnvironmentVariables {
  // Implicit conversion turns any non-empty string (including "false") into true, so parse flags explicitly.
  const normalized: Record<string, unknown> = { ...config };
  for (const key of BOOLEAN_KEYS) {
    const value = normalized[key];
    if (typeof value === "string") normalized[key] = value.trim().toLowerCase() === "true";
  }
  const validatedConfig = plainToInstance(EnvironmentVariables, normalized, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Config validation error: ${errors.toString()}`);
  }

  try {
    parseDurationSeconds(validatedConfig.JWT_EXPIRES_IN);
    parseDurationSeconds(validatedConfig.REFRESH_TOKEN_EXPIRES_IN);
  } catch (err) {
    throw new Error(`Config validation error: ${(err as Error).message}`);
  }

  if (validatedConfig.NODE_ENV === Environment.Production) {
    const missing = PRODUCTION_REQUIRED_SECRETS.filter((key) => !String(validatedConfig[key] ?? "").trim());
    if (missing.length > 0) {
      throw new Error(`Config validation error: missing required production secrets: ${missing.join(", ")}`);
    }
    if (validatedConfig.ENABLE_PAYOUTS) {
      console.warn("WARNING: ENABLE_PAYOUTS=true in production: Paystack transfers to runners and vendors are live (ADR-0007).");
    }
    if (validatedConfig.ENABLE_PAYMENT_SIMULATION) {
      throw new Error("Config validation error: ENABLE_PAYMENT_SIMULATION must be false in production");
    }
    if (!validatedConfig.WEB_APP_URL.startsWith("https://")) {
      throw new Error("Config validation error: WEB_APP_URL must be an HTTPS origin in production");
    }
    try {
      parseAllowedOrigins(validatedConfig.CORS_ORIGIN, validatedConfig.NODE_ENV);
    } catch (err) {
      throw new Error(`Config validation error: ${(err as Error).message}`);
    }
  }

  return validatedConfig;
}

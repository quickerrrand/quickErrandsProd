import { plainToInstance } from "class-transformer";
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
  validateSync,
} from "class-validator";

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
  DB_PORT: number = 5433;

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

  @IsString()
  @IsOptional()
  S3_ENDPOINT: string = "http://localhost:9000";

  @IsString()
  @IsOptional()
  S3_REGION: string = "auto";

  @IsString()
  @IsOptional()
  S3_ACCESS_KEY: string = "minioadmin";

  @IsString()
  @IsOptional()
  S3_SECRET_KEY: string = "minioadmin";

  @IsString()
  @IsOptional()
  S3_PUBLIC_BUCKET: string = "quickerrand-public";

  @IsString()
  @IsOptional()
  S3_PRIVATE_BUCKET: string = "quickerrand-private";

  @IsString()
  @IsOptional()
  CDN_BASE_URL: string = "http://localhost:9000/quickerrand-public";

  @IsString()
  @IsOptional()
  IMAGEKIT_PUBLIC_KEY: string = "public_quickerrand_demo";

  @IsString()
  @IsOptional()
  IMAGEKIT_PRIVATE_KEY: string = "private_quickerrand_demo";

  @IsString()
  @IsOptional()
  IMAGEKIT_URL_ENDPOINT: string = "https://ik.imagekit.io/quickerrand";

  @IsString()
  @IsOptional()
  PAYSTACK_SECRET_KEY: string = "sk_test_quickerrand_demo_secret_key";

  @IsString()
  @IsOptional()
  PAYSTACK_PUBLIC_KEY: string = "pk_test_quickerrand_demo_public_key";

  @IsString()
  @IsOptional()
  PAYSTACK_WEBHOOK_SECRET: string = "sk_test_quickerrand_demo_secret_key";

  @IsString()
  @IsOptional()
  PAYSTACK_BASE_URL: string = "https://api.paystack.co";

  @IsString()
  @IsOptional()
  VAPID_PUBLIC_KEY: string = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSPOSnf3jfGl8FjXV16n-UjgZNf0hEcON27o";

  @IsString()
  @IsOptional()
  VAPID_PRIVATE_KEY: string = "UUxlPoKGFrjhUivxIkv69yViEuiBIa-Ib9-SkvMeAtA";

  @IsString()
  @IsOptional()
  VAPID_SUBJECT: string = "mailto:ops@quickerrand.ng";

  @IsString()
  @IsOptional()
  TERMII_API_KEY: string = "termii_test_api_key_placeholder";

  @IsString()
  @IsOptional()
  TERMII_SENDER_ID: string = "QuickErrand";

  @IsString()
  @IsOptional()
  TERMII_BASE_URL: string = "https://api.ng.termii.com";

  @IsString()
  @IsOptional()
  CORS_ORIGIN?: string;
}

export function validateConfig(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Config validation error: ${errors.toString()}`);
  }

  if (validatedConfig.NODE_ENV === Environment.Production) {
    const origins = validatedConfig.CORS_ORIGIN
      ?.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean) ?? [];
    if (origins.length === 0 || origins.includes("*")) {
      throw new Error("Config validation error: CORS_ORIGIN must list explicit origins in production");
    }
    for (const origin of origins) {
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        throw new Error("Config validation error: CORS_ORIGIN must contain valid HTTPS origins in production");
      }
      if (parsed.protocol !== "https:" || parsed.origin !== origin) {
        throw new Error("Config validation error: CORS_ORIGIN must contain exact HTTPS origins in production");
      }
    }
  }

  return validatedConfig;
}

export declare enum Environment {
    Development = "development",
    Production = "production",
    Test = "test"
}
export declare class EnvironmentVariables {
    NODE_ENV: Environment;
    PORT: number;
    DATABASE_URL?: string;
    DB_SSL?: string;
    DB_HOST: string;
    DB_PORT: number;
    DB_USER: string;
    DB_PASSWORD: string;
    DB_NAME: string;
    REDIS_URL?: string;
    REDIS_PASSWORD?: string;
    REDIS_HOST: string;
    REDIS_PORT: number;
    JWT_SECRET: string;
    JWT_EXPIRES_IN: string;
    REFRESH_TOKEN_EXPIRES_IN: string;
    S3_ENDPOINT: string;
    S3_REGION: string;
    S3_ACCESS_KEY: string;
    S3_SECRET_KEY: string;
    S3_PUBLIC_BUCKET: string;
    S3_PRIVATE_BUCKET: string;
    CDN_BASE_URL: string;
    IMAGEKIT_PUBLIC_KEY: string;
    IMAGEKIT_PRIVATE_KEY: string;
    IMAGEKIT_URL_ENDPOINT: string;
    PAYSTACK_SECRET_KEY: string;
    PAYSTACK_PUBLIC_KEY: string;
    PAYSTACK_WEBHOOK_SECRET: string;
    PAYSTACK_BASE_URL: string;
    VAPID_PUBLIC_KEY: string;
    VAPID_PRIVATE_KEY: string;
    VAPID_SUBJECT: string;
    TERMII_API_KEY: string;
    TERMII_SENDER_ID: string;
    TERMII_BASE_URL: string;
    CORS_ORIGIN?: string;
}
export declare function validateConfig(config: Record<string, unknown>): EnvironmentVariables;

import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Logger } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import cookieParser = require("cookie-parser");
import { AppModule } from "./app.module";
import { createCorsOriginValidator, parseAllowedOrigins } from "./config/cors.policy";
import { TrackingIoAdapter } from "./common/adapters/tracking-io.adapter";
import { createAppLogger } from "./common/logging/json-logger";
import { requestIdMiddleware } from "./common/logging/request-context";
import { initSentry } from "./common/logging/sentry";

initSentry("api");

async function bootstrap() {
  const logger = new Logger("Bootstrap");
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, bufferLogs: true });
  app.useLogger(createAppLogger("api"));
  app.enableShutdownHooks();
  app.use(requestIdMiddleware);
  const config = app.get(ConfigService);

  // Behind the load balancer req.ip must be the client address, or rate limits key on the proxy.
  app.set("trust proxy", config.get<number>("TRUST_PROXY_HOPS", 1));

  // Security Headers with Cross-Origin Resource Policy allowed for SPA frontend
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    }),
  );

  // Parse HTTP Cookies for secure session tokens
  app.use(cookieParser());

  // CORS Configuration
  const allowedOrigins = parseAllowedOrigins(
    config.get<string>("CORS_ORIGIN"),
    config.get<string>("NODE_ENV"),
  );

  app.enableCors({
    origin: createCorsOriginValidator(allowedOrigins),
    credentials: true,
  });
  app.useWebSocketAdapter(new TrackingIoAdapter(app, allowedOrigins));

  // Validation pipe and exception filter are registered once, as APP_PIPE / APP_FILTER in AppModule.

  // Global API Prefix
  app.setGlobalPrefix("api/v1");

  const swaggerEnabled =
    config.get<string>("NODE_ENV") !== "production" || config.get<boolean>("ENABLE_SWAGGER") === true;
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle("QuickErrand Production API")
      .setDescription("Campus Vendor Marketplace & Task Fulfillment Platform API")
      .setVersion("1.0.0")
      .addBearerAuth()
      .build();
    SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, swaggerConfig));
  }

  const port = process.env.PORT || 4000;
  await app.listen(port);
  logger.log(`QuickErrand API server is running on http://localhost:${port}/api/v1`);
  if (swaggerEnabled) logger.log(`OpenAPI documentation available on http://localhost:${port}/api/docs`);
}

bootstrap().catch((err) => {
  console.error("Fatal error during bootstrap:", err);
  process.exit(1);
});

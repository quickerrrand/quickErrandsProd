import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe, Logger } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import cookieParser = require("cookie-parser");
import { AppModule } from "./app.module";
import { GlobalExceptionFilter } from "./common/filters/http-exception.filter";
import { createCorsOriginValidator, parseAllowedOrigins } from "./config/cors.policy";
import { TrackingIoAdapter } from "./common/adapters/tracking-io.adapter";

async function bootstrap() {
  const logger = new Logger("Bootstrap");
  const app = await NestFactory.create(AppModule, { rawBody: true });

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
  const config = app.get(ConfigService);
  const allowedOrigins = parseAllowedOrigins(
    config.get<string>("CORS_ORIGIN"),
    config.get<string>("NODE_ENV"),
  );

  app.enableCors({
    origin: createCorsOriginValidator(allowedOrigins),
    credentials: true,
  });
  app.useWebSocketAdapter(new TrackingIoAdapter(app, allowedOrigins));

  // Global Validation & Exception Filters
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Global API Prefix
  app.setGlobalPrefix("api/v1");

  // Swagger OpenAPI Documentation
  const swaggerConfig = new DocumentBuilder()
    .setTitle("QuickErrand Production API")
    .setDescription("Campus Vendor Marketplace & Task Fulfillment Platform API")
    .setVersion("1.0.0")
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("api/docs", app, document);

  const port = process.env.PORT || 4000;
  await app.listen(port);
  logger.log(`QuickErrand API server is running on http://localhost:${port}/api/v1`);
  logger.log(`OpenAPI documentation available on http://localhost:${port}/api/docs`);
}

bootstrap().catch((err) => {
  console.error("Fatal error during bootstrap:", err);
  process.exit(1);
});

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const config_1 = require("@nestjs/config");
const helmet_1 = require("helmet");
const cookieParser = require("cookie-parser");
const app_module_1 = require("./app.module");
const http_exception_filter_1 = require("./common/filters/http-exception.filter");
const cors_policy_1 = require("./config/cors.policy");
const tracking_io_adapter_1 = require("./common/adapters/tracking-io.adapter");
async function bootstrap() {
    const logger = new common_1.Logger("Bootstrap");
    const app = await core_1.NestFactory.create(app_module_1.AppModule, { rawBody: true });
    app.use((0, helmet_1.default)({
        crossOriginResourcePolicy: { policy: "cross-origin" },
        crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    }));
    app.use(cookieParser());
    const config = app.get(config_1.ConfigService);
    const allowedOrigins = (0, cors_policy_1.parseAllowedOrigins)(config.get("CORS_ORIGIN"), config.get("NODE_ENV"));
    app.enableCors({
        origin: (0, cors_policy_1.createCorsOriginValidator)(allowedOrigins),
        credentials: true,
    });
    app.useWebSocketAdapter(new tracking_io_adapter_1.TrackingIoAdapter(app, allowedOrigins));
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
    }));
    app.useGlobalFilters(new http_exception_filter_1.GlobalExceptionFilter());
    app.setGlobalPrefix("api/v1");
    const swaggerConfig = new swagger_1.DocumentBuilder()
        .setTitle("QuickErrand Production API")
        .setDescription("Campus Vendor Marketplace & Task Fulfillment Platform API")
        .setVersion("1.0.0")
        .addBearerAuth()
        .build();
    const document = swagger_1.SwaggerModule.createDocument(app, swaggerConfig);
    swagger_1.SwaggerModule.setup("api/docs", app, document);
    const port = process.env.PORT || 4000;
    await app.listen(port);
    logger.log(`QuickErrand API server is running on http://localhost:${port}/api/v1`);
    logger.log(`OpenAPI documentation available on http://localhost:${port}/api/docs`);
}
bootstrap().catch((err) => {
    console.error("Fatal error during bootstrap:", err);
    process.exit(1);
});
//# sourceMappingURL=main.js.map
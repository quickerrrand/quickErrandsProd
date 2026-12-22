import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger, Module } from "@nestjs/common";
import { AppModule } from "./app.module";
import { WorkerModule } from "./modules/workers/worker.module";
import { WorkerSchedulerService } from "./modules/workers/services/worker-scheduler.service";
import { createAppLogger } from "./common/logging/json-logger";
import { initSentry } from "./common/logging/sentry";

initSentry("worker");

/** Imports WorkerModule explicitly so the worker does not depend on AppModule including it. */
@Module({ imports: [AppModule, WorkerModule] })
class WorkerRootModule {}

async function bootstrapWorker() {
  const logger = new Logger("WorkerProcess");
  const app = await NestFactory.createApplicationContext(WorkerRootModule, { bufferLogs: true });
  app.useLogger(createAppLogger("worker"));
  app.enableShutdownHooks();
  app.get(WorkerSchedulerService).start();
  logger.log("QuickErrand worker started: outbox, dispatch-offer and inventory sweepers scheduled.");
}

bootstrapWorker().catch((err) => {
  console.error("Fatal error during worker bootstrap:", err);
  process.exit(1);
});

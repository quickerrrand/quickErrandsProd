import { Module } from "@nestjs/common";
import { StorageModule } from "../../common/storage/storage.module";
import { RetentionService } from "./retention.service";

/** Data retention purges; scheduled daily by the worker (see RetentionService.runOnce). */
@Module({
  imports: [StorageModule],
  providers: [RetentionService],
  exports: [RetentionService],
})
export class RetentionModule {}

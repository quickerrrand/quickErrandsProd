import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { RunnerProfile } from "./entities/runner-profile.entity";
import { RunnerPresence } from "./entities/runner-presence.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole } from "../auth/entities/account-role.entity";
import { RunnerService } from "./runner.service";
import { RunnerController } from "./runner.controller";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RunnerProfile,
      RunnerPresence,
      Campus,
      AccountRole,
    ]),
  ],
  controllers: [RunnerController],
  providers: [RunnerService],
  exports: [RunnerService],
})
export class RunnerModule {}

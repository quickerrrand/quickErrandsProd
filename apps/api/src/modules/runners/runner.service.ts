import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import {
  RunnerProfile,
  RunnerStatus,
} from "./entities/runner-profile.entity";
import { RunnerPresence } from "./entities/runner-presence.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole, AccountRoleType } from "../auth/entities/account-role.entity";
import {
  OnboardRunnerDto,
  UpdateRunnerLocationDto,
} from "./dto/runner.dto";

@Injectable()
export class RunnerService {
  constructor(
    @InjectRepository(RunnerProfile)
    private readonly runnerRepo: Repository<RunnerProfile>,
    @InjectRepository(RunnerPresence)
    private readonly presenceRepo: Repository<RunnerPresence>,
    @InjectRepository(Campus)
    private readonly campusRepo: Repository<Campus>,
    @InjectRepository(AccountRole)
    private readonly roleRepo: Repository<AccountRole>,
  ) {}

  async onboardRunner(accountId: string, dto: OnboardRunnerDto): Promise<RunnerProfile> {
    const identityDocumentKey = this.validateIdentityDocument(dto);
    const campus = await this.campusRepo.findOne({
      where: { id: dto.campusId, isActive: true },
    });
    if (!campus) {
      throw new NotFoundException(`Campus ${dto.campusId} not found or inactive`);
    }

    const existing = await this.runnerRepo.findOne({ where: { accountId } });
    if (existing) {
      throw new ConflictException("Runner profile already exists for this account");
    }

    // SAFETY INVARIANT: Cooking Gas is ALWAYS false upon signup.
    const runner = this.runnerRepo.create({
      accountId,
      campusId: dto.campusId,
      vehicleType: dto.vehicleType,
      // student_id_url is the existing non-null canonical private identity reference.
      // Keep the legacy national field only as a compatibility duplicate.
      studentIdUrl: identityDocumentKey,
      nationalIdUrl: dto.nationalIdUrl ? identityDocumentKey : undefined,
      isVerified: false,
      isGasEligible: false,
      status: RunnerStatus.PENDING_REVIEW,
    });

    const savedRunner = await this.runnerRepo.save(runner);

    // Initialize presence
    const presence = this.presenceRepo.create({
      runnerId: savedRunner.id,
      location: {
        type: "Point",
        coordinates: [7.649, 11.152],
      },
      isOnline: false,
    });
    await this.presenceRepo.save(presence);

    // Grant RUNNER role
    const existingRole = await this.roleRepo.findOne({
      where: { accountId, role: AccountRoleType.RUNNER },
    });
    if (!existingRole) {
      const newRole = this.roleRepo.create({
        accountId,
        role: AccountRoleType.RUNNER,
      });
      await this.roleRepo.save(newRole);
    }

    return savedRunner;
  }

  async getProfile(accountId: string): Promise<RunnerProfile> {
    const runner = await this.runnerRepo.findOne({
      where: { accountId },
      relations: ["presence"],
    });
    if (!runner) {
      throw new NotFoundException("Runner profile not found");
    }
    return runner;
  }

  async getProfileById(runnerId: string): Promise<RunnerProfile | null> {
    return this.runnerRepo.findOne({
      where: { id: runnerId },
      relations: ["presence", "account"],
    });
  }

  async setOnlineStatus(accountId: string, isOnline: boolean): Promise<{ isOnline: boolean }> {
    const runner = await this.runnerRepo.findOne({ where: { accountId } });
    if (!runner) {
      throw new NotFoundException("Runner profile not found");
    }

    if (isOnline && runner.status !== RunnerStatus.APPROVED) {
      throw new ForbiddenException("Runner profile must be approved before going online");
    }

    let presence = await this.presenceRepo.findOne({ where: { runnerId: runner.id } });
    if (!presence) {
      presence = this.presenceRepo.create({
        runnerId: runner.id,
        location: {
          type: "Point",
          coordinates: [7.649, 11.152],
        },
        isOnline,
      });
    } else {
      presence.isOnline = isOnline;
    }

    await this.presenceRepo.save(presence);
    return { isOnline };
  }

  async updateLocation(accountId: string, dto: UpdateRunnerLocationDto): Promise<void> {
    const runner = await this.runnerRepo.findOne({ where: { accountId } });
    if (!runner) {
      throw new NotFoundException("Runner profile not found");
    }

    const point = {
      type: "Point",
      coordinates: [dto.longitude, dto.latitude],
    };

    let presence = await this.presenceRepo.findOne({ where: { runnerId: runner.id } });
    if (!presence) {
      presence = this.presenceRepo.create({
        runnerId: runner.id,
        location: point,
        accuracyMeters: dto.accuracyMeters,
        isOnline: false,
      });
    } else {
      presence.location = point;
      if (dto.accuracyMeters !== undefined) {
        presence.accuracyMeters = dto.accuracyMeters;
      }
    }

    await this.presenceRepo.save(presence);
  }

  // PostGIS spatial proximity runner search with Gas Refill gating
  async findAvailableRunners(
    campusId: string,
    latitude: number,
    longitude: number,
    radiusMeters = 5000,
    serviceType?: string,
  ): Promise<RunnerProfile[]> {
    const qb = this.runnerRepo
      .createQueryBuilder("runner")
      .innerJoinAndSelect("runner.presence", "presence")
      .where("runner.campus_id = :campusId", { campusId })
      .andWhere("runner.status = :status", { status: RunnerStatus.APPROVED })
      .andWhere("presence.is_online = TRUE")
      .andWhere(
        "ST_DWithin(presence.location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :radiusMeters)",
        { lng: longitude, lat: latitude, radiusMeters },
      );

    // SAFETY INVARIANT: If cooking gas refill, strictly restrict to gas-approved runners
    if (
      serviceType === "COOKING_GAS_REFILL" ||
      serviceType === "COOKING_GAS"
    ) {
      qb.andWhere("runner.is_gas_eligible = TRUE");
    }

    qb.orderBy(
      "ST_Distance(presence.location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography)",
      "ASC",
    );

    return qb.getMany();
  }

  private validateIdentityDocument(dto: OnboardRunnerDto): string {
    const provided = [dto.studentIdUrl, dto.nationalIdUrl].filter(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    );
    if (
      provided.length !== 1 ||
      (typeof dto.studentIdUrl === "string" && !dto.studentIdUrl.trim()) ||
      (typeof dto.nationalIdUrl === "string" && !dto.nationalIdUrl.trim())
    ) {
      throw new BadRequestException("Provide exactly one identity document: studentIdUrl or nationalIdUrl");
    }

    const key = provided[0];
    const safeRunnerKey = /^runners\/(?:[A-Za-z0-9][A-Za-z0-9._-]*)(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;
    if (!safeRunnerKey.test(key) || key.includes("..") || /[\\?#]/.test(key)) {
      throw new BadRequestException("Identity document must be a private runners/ object key");
    }
    return key;
  }
}

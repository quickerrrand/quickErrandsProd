"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RunnerService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const runner_profile_entity_1 = require("./entities/runner-profile.entity");
const runner_presence_entity_1 = require("./entities/runner-presence.entity");
const campus_entity_1 = require("../campus/entities/campus.entity");
const account_role_entity_1 = require("../auth/entities/account-role.entity");
let RunnerService = class RunnerService {
    runnerRepo;
    presenceRepo;
    campusRepo;
    roleRepo;
    constructor(runnerRepo, presenceRepo, campusRepo, roleRepo) {
        this.runnerRepo = runnerRepo;
        this.presenceRepo = presenceRepo;
        this.campusRepo = campusRepo;
        this.roleRepo = roleRepo;
    }
    async onboardRunner(accountId, dto) {
        const campus = await this.campusRepo.findOne({
            where: { id: dto.campusId, isActive: true },
        });
        if (!campus) {
            throw new common_1.NotFoundException(`Campus ${dto.campusId} not found or inactive`);
        }
        const existing = await this.runnerRepo.findOne({ where: { accountId } });
        if (existing) {
            throw new common_1.ConflictException("Runner profile already exists for this account");
        }
        const runner = this.runnerRepo.create({
            accountId,
            campusId: dto.campusId,
            vehicleType: dto.vehicleType,
            studentIdUrl: dto.studentIdUrl,
            nationalIdUrl: dto.nationalIdUrl,
            isVerified: false,
            isGasEligible: false,
            status: runner_profile_entity_1.RunnerStatus.PENDING_REVIEW,
        });
        const savedRunner = await this.runnerRepo.save(runner);
        const presence = this.presenceRepo.create({
            runnerId: savedRunner.id,
            location: {
                type: "Point",
                coordinates: [7.649, 11.152],
            },
            isOnline: false,
        });
        await this.presenceRepo.save(presence);
        const existingRole = await this.roleRepo.findOne({
            where: { accountId, role: account_role_entity_1.AccountRoleType.RUNNER },
        });
        if (!existingRole) {
            const newRole = this.roleRepo.create({
                accountId,
                role: account_role_entity_1.AccountRoleType.RUNNER,
            });
            await this.roleRepo.save(newRole);
        }
        return savedRunner;
    }
    async getProfile(accountId) {
        const runner = await this.runnerRepo.findOne({
            where: { accountId },
            relations: ["presence"],
        });
        if (!runner) {
            throw new common_1.NotFoundException("Runner profile not found");
        }
        return runner;
    }
    async getProfileById(runnerId) {
        return this.runnerRepo.findOne({
            where: { id: runnerId },
            relations: ["presence", "account"],
        });
    }
    async setOnlineStatus(accountId, isOnline) {
        const runner = await this.runnerRepo.findOne({ where: { accountId } });
        if (!runner) {
            throw new common_1.NotFoundException("Runner profile not found");
        }
        if (isOnline && runner.status !== runner_profile_entity_1.RunnerStatus.APPROVED) {
            throw new common_1.ForbiddenException("Runner profile must be approved before going online");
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
        }
        else {
            presence.isOnline = isOnline;
        }
        await this.presenceRepo.save(presence);
        return { isOnline };
    }
    async updateLocation(accountId, dto) {
        const runner = await this.runnerRepo.findOne({ where: { accountId } });
        if (!runner) {
            throw new common_1.NotFoundException("Runner profile not found");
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
        }
        else {
            presence.location = point;
            if (dto.accuracyMeters !== undefined) {
                presence.accuracyMeters = dto.accuracyMeters;
            }
        }
        await this.presenceRepo.save(presence);
    }
    async setGasEligibility(adminId, runnerId, isEligible) {
        const runner = await this.runnerRepo.findOne({
            where: [{ id: runnerId }, { accountId: runnerId }],
        });
        if (!runner) {
            throw new common_1.NotFoundException(`Runner ${runnerId} not found`);
        }
        runner.isGasEligible = isEligible;
        runner.gasEligibilityApprovedBy = isEligible ? adminId : undefined;
        runner.gasEligibilityApprovedAt = isEligible ? new Date() : undefined;
        return this.runnerRepo.save(runner);
    }
    async setRunnerStatus(runnerId, status) {
        const runner = await this.runnerRepo.findOne({
            where: [{ id: runnerId }, { accountId: runnerId }],
        });
        if (!runner) {
            throw new common_1.NotFoundException(`Runner ${runnerId} not found`);
        }
        runner.status = status;
        runner.isVerified = status === runner_profile_entity_1.RunnerStatus.APPROVED;
        return this.runnerRepo.save(runner);
    }
    async findAvailableRunners(campusId, latitude, longitude, radiusMeters = 5000, serviceType) {
        const qb = this.runnerRepo
            .createQueryBuilder("runner")
            .innerJoinAndSelect("runner.presence", "presence")
            .where("runner.campus_id = :campusId", { campusId })
            .andWhere("runner.status = :status", { status: runner_profile_entity_1.RunnerStatus.APPROVED })
            .andWhere("presence.is_online = TRUE")
            .andWhere("ST_DWithin(presence.location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :radiusMeters)", { lng: longitude, lat: latitude, radiusMeters });
        if (serviceType === "COOKING_GAS_REFILL" ||
            serviceType === "COOKING_GAS") {
            qb.andWhere("runner.is_gas_eligible = TRUE");
        }
        qb.orderBy("ST_Distance(presence.location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography)", "ASC");
        return qb.getMany();
    }
};
exports.RunnerService = RunnerService;
exports.RunnerService = RunnerService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(runner_profile_entity_1.RunnerProfile)),
    __param(1, (0, typeorm_1.InjectRepository)(runner_presence_entity_1.RunnerPresence)),
    __param(2, (0, typeorm_1.InjectRepository)(campus_entity_1.Campus)),
    __param(3, (0, typeorm_1.InjectRepository)(account_role_entity_1.AccountRole)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], RunnerService);
//# sourceMappingURL=runner.service.js.map
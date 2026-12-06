import { Repository } from "typeorm";
import { RunnerProfile, RunnerStatus } from "./entities/runner-profile.entity";
import { RunnerPresence } from "./entities/runner-presence.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole } from "../auth/entities/account-role.entity";
import { OnboardRunnerDto, UpdateRunnerLocationDto } from "./dto/runner.dto";
export declare class RunnerService {
    private readonly runnerRepo;
    private readonly presenceRepo;
    private readonly campusRepo;
    private readonly roleRepo;
    constructor(runnerRepo: Repository<RunnerProfile>, presenceRepo: Repository<RunnerPresence>, campusRepo: Repository<Campus>, roleRepo: Repository<AccountRole>);
    onboardRunner(accountId: string, dto: OnboardRunnerDto): Promise<RunnerProfile>;
    getProfile(accountId: string): Promise<RunnerProfile>;
    getProfileById(runnerId: string): Promise<RunnerProfile | null>;
    setOnlineStatus(accountId: string, isOnline: boolean): Promise<{
        isOnline: boolean;
    }>;
    updateLocation(accountId: string, dto: UpdateRunnerLocationDto): Promise<void>;
    setGasEligibility(adminId: string, runnerId: string, isEligible: boolean): Promise<RunnerProfile>;
    setRunnerStatus(runnerId: string, status: RunnerStatus): Promise<RunnerProfile>;
    findAvailableRunners(campusId: string, latitude: number, longitude: number, radiusMeters?: number, serviceType?: string): Promise<RunnerProfile[]>;
}

import { RunnerService } from "./runner.service";
import { RunnerProfile } from "./entities/runner-profile.entity";
import { OnboardRunnerDto, UpdateRunnerLocationDto, ToggleOnlineStatusDto } from "./dto/runner.dto";
export declare class RunnerController {
    private readonly runnerService;
    constructor(runnerService: RunnerService);
    onboard(accountId: string, dto: OnboardRunnerDto): Promise<Omit<RunnerProfile, "studentIdUrl" | "nationalIdUrl">>;
    getProfile(accountId: string): Promise<Omit<RunnerProfile, "studentIdUrl" | "nationalIdUrl">>;
    toggleStatus(accountId: string, dto: ToggleOnlineStatusDto): Promise<{
        isOnline: boolean;
    }>;
    updateLocation(accountId: string, dto: UpdateRunnerLocationDto): Promise<{
        success: boolean;
    }>;
    private publicProfile;
}

import { describe, it, expect, beforeEach, vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { HealthController } from "../src/modules/health/health.controller";
import { HealthService } from "../src/modules/health/health.service";

describe("HealthController", () => {
  let controller: HealthController;
  let service: HealthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: HealthService,
          useValue: {
            checkHealth: vi.fn().mockResolvedValue({
              status: "ok",
              timestamp: new Date().toISOString(),
              uptimeSeconds: 120,
              version: "1.0.0",
              services: {
                database: "healthy",
                redis: "healthy",
              },
            }),
          },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
    service = module.get<HealthService>(HealthService);
  });

  it("should return healthy status with database and redis states", async () => {
    const res = { status: vi.fn() } as any;
    const result = await controller.getHealth(res);
    expect(res.status).not.toHaveBeenCalled();
    expect(result.status).toBe("ok");
    expect(result.services.database).toBe("healthy");
    expect(result.services.redis).toBe("healthy");
    expect(result.version).toBe("1.0.0");
    expect(service.checkHealth).toHaveBeenCalled();
  });

  it("answers 503 when a dependency is unhealthy", async () => {
    (service.checkHealth as any).mockResolvedValueOnce({ status: "degraded", services: { database: "unhealthy", redis: "healthy" } });
    const res = { status: vi.fn() } as any;
    await controller.getHealth(res);
    expect(res.status).toHaveBeenCalledWith(503);
  });
});

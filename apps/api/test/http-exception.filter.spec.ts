import { describe, it, expect, beforeEach, vi } from "vitest";
import { HttpException, HttpStatus, ArgumentsHost } from "@nestjs/common";
import { QueryFailedError } from "typeorm";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";

describe("GlobalExceptionFilter", () => {
  let filter: GlobalExceptionFilter;

  beforeEach(() => {
    filter = new GlobalExceptionFilter();
  });

  it("should catch HttpException and format uniform error envelope", () => {
    const status = HttpStatus.BAD_REQUEST;
    const exception = new HttpException(
      {
        code: "INVALID_INPUT",
        message: "Validation failed",
        details: [{ field: "phone", reason: "invalid format" }],
      },
      status,
    );

    const jsonMock = vi.fn();
    const statusMock = vi.fn().mockReturnValue({ json: jsonMock });

    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: statusMock }),
        getRequest: () => ({ url: "/api/v1/orders" }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(exception, host);

    expect(statusMock).toHaveBeenCalledWith(status);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: "INVALID_INPUT",
          message: "Validation failed",
          path: "/api/v1/orders",
        }),
      }),
    );
  });

  it("never logs query parameters of database errors", () => {
    const logged: string[] = [];
    (filter as any).logger = { error: (...args: unknown[]) => logged.push(args.map(String).join(" ")) };
    const err = new QueryFailedError("INSERT INTO accounts", ["victim@abu.edu.ng", "+2348011112222"], Object.assign(new Error("dup"), { code: "23505" }));
    const statusMock = vi.fn().mockReturnValue({ json: vi.fn() });
    const host = {
      switchToHttp: () => ({ getResponse: () => ({ status: statusMock }), getRequest: () => ({ url: "/x" }) }),
    } as unknown as ArgumentsHost;

    filter.catch(err, host);

    expect(statusMock).toHaveBeenCalledWith(500);
    expect(logged.join("\n")).toContain("23505");
    expect(logged.join("\n")).not.toContain("victim@abu.edu.ng");
    expect(logged.join("\n")).not.toContain("+2348011112222");
  });
});

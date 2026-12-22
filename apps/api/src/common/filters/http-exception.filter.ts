import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Request, Response } from "express";
import { QueryFailedError } from "typeorm";

export interface ErrorResponseEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
    path: string;
    timestamp: string;
  };
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_SERVER_ERROR";
    let message = "An unexpected error occurred. Please try again later.";
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === "string") {
        message = res;
        code = this.statusToCode(status);
      } else if (typeof res === "object" && res !== null) {
        const body = res as Record<string, unknown>;
        message = (body.message as string) || message;
        code = (body.code as string) || this.statusToCode(status);
        details = body.details || body.errors || undefined;
      }
    } else {
      if (exception instanceof QueryFailedError) {
        // Never log query/parameters/driver detail: they carry user PII (emails, phones, addresses).
        const pgCode = (exception.driverError as { code?: string } | undefined)?.code ?? "unknown";
        this.logger.error(`Unhandled database error (pg code ${pgCode}): ${exception.message}`);
      } else {
        this.logger.error("Unhandled exception caught:", exception instanceof Error ? exception.stack : String(exception));
      }
      if (process.env.NODE_ENV !== "production") {
        details = (exception as any)?.message || String(exception);
      }
    }

    const payload: ErrorResponseEnvelope = {
      error: {
        code,
        message: Array.isArray(message) ? message[0] : message,
        details: Array.isArray(message) && !details ? message : details,
        path: request?.url || "unknown",
        timestamp: new Date().toISOString(),
      },
    };

    response.status(status).json(payload);
  }

  private statusToCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return "BAD_REQUEST";
      case HttpStatus.UNAUTHORIZED:
        return "UNAUTHORIZED";
      case HttpStatus.FORBIDDEN:
        return "FORBIDDEN";
      case HttpStatus.NOT_FOUND:
        return "NOT_FOUND";
      case HttpStatus.CONFLICT:
        return "CONFLICT";
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return "UNPROCESSABLE_ENTITY";
      case HttpStatus.TOO_MANY_REQUESTS:
        return "TOO_MANY_REQUESTS";
      default:
        return "INTERNAL_SERVER_ERROR";
    }
  }
}

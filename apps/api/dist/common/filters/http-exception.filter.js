"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var GlobalExceptionFilter_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GlobalExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
let GlobalExceptionFilter = GlobalExceptionFilter_1 = class GlobalExceptionFilter {
    logger = new common_1.Logger(GlobalExceptionFilter_1.name);
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse();
        const request = ctx.getRequest();
        let status = common_1.HttpStatus.INTERNAL_SERVER_ERROR;
        let code = "INTERNAL_SERVER_ERROR";
        let message = "An unexpected error occurred. Please try again later.";
        let details = undefined;
        if (exception instanceof common_1.HttpException) {
            status = exception.getStatus();
            const res = exception.getResponse();
            if (typeof res === "string") {
                message = res;
                code = this.statusToCode(status);
            }
            else if (typeof res === "object" && res !== null) {
                const body = res;
                message = body.message || message;
                code = body.code || this.statusToCode(status);
                details = body.details || body.errors || undefined;
            }
        }
        else {
            this.logger.error("Unhandled exception caught:", exception);
            if (process.env.NODE_ENV !== "production") {
                details = exception?.message || String(exception);
            }
        }
        const payload = {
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
    statusToCode(status) {
        switch (status) {
            case common_1.HttpStatus.BAD_REQUEST:
                return "BAD_REQUEST";
            case common_1.HttpStatus.UNAUTHORIZED:
                return "UNAUTHORIZED";
            case common_1.HttpStatus.FORBIDDEN:
                return "FORBIDDEN";
            case common_1.HttpStatus.NOT_FOUND:
                return "NOT_FOUND";
            case common_1.HttpStatus.CONFLICT:
                return "CONFLICT";
            case common_1.HttpStatus.UNPROCESSABLE_ENTITY:
                return "UNPROCESSABLE_ENTITY";
            case common_1.HttpStatus.TOO_MANY_REQUESTS:
                return "TOO_MANY_REQUESTS";
            default:
                return "INTERNAL_SERVER_ERROR";
        }
    }
};
exports.GlobalExceptionFilter = GlobalExceptionFilter;
exports.GlobalExceptionFilter = GlobalExceptionFilter = GlobalExceptionFilter_1 = __decorate([
    (0, common_1.Catch)()
], GlobalExceptionFilter);
//# sourceMappingURL=http-exception.filter.js.map
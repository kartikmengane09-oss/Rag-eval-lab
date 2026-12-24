"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var AllExceptionsFilter_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AllExceptionsFilter = void 0;
const common_1 = require("@nestjs/common");
let AllExceptionsFilter = AllExceptionsFilter_1 = class AllExceptionsFilter {
    logger = new common_1.Logger(AllExceptionsFilter_1.name);
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse();
        const request = ctx.getRequest();
        let status = common_1.HttpStatus.INTERNAL_SERVER_ERROR;
        let message = 'Internal server error';
        let error = 'InternalServerError';
        if (exception instanceof common_1.HttpException) {
            status = exception.getStatus();
            const body = exception.getResponse();
            if (typeof body === 'string') {
                message = body;
            }
            else if (body && typeof body === 'object') {
                const res = body;
                message = res.message ?? exception.message;
                error = res.error ?? exception.name;
            }
            else {
                message = exception.message;
            }
        }
        else if (exception instanceof Error) {
            // Never leak stack traces or internal secrets to clients.
            this.logger.error(`Unhandled error on ${request?.method} ${request?.url}: ${exception.message}`, exception.stack);
            if (exception.code === 'LIMIT_FILE_SIZE') {
                status = common_1.HttpStatus.PAYLOAD_TOO_LARGE;
                error = 'PayloadTooLarge';
                message = 'Uploaded file exceeds the maximum allowed size.';
            }
        }
        if (response && typeof response.status === 'function' && !response.headersSent) {
            response.status(status).json({
                statusCode: status,
                error,
                message,
                timestamp: new Date().toISOString(),
                path: request?.url ?? '',
            });
        }
    }
};
exports.AllExceptionsFilter = AllExceptionsFilter;
exports.AllExceptionsFilter = AllExceptionsFilter = AllExceptionsFilter_1 = __decorate([
    (0, common_1.Catch)()
], AllExceptionsFilter);
//# sourceMappingURL=http-exception.filter.js.map
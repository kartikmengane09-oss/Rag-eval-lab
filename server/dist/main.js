"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
require("reflect-metadata");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const app_module_1 = require("./app.module");
const config_1 = require("./common/config");
const http_exception_filter_1 = require("./common/http-exception.filter");
async function bootstrap() {
    const config = (0, config_1.loadConfig)();
    const app = await core_1.NestFactory.create(app_module_1.AppModule);
    // Honor the single reverse proxy in the supplied Compose deployment for per-client limits.
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
    app.enableCors({ origin: config.corsOrigin.split(',').map((origin) => origin.trim()) });
    app.useGlobalFilters(new http_exception_filter_1.AllExceptionsFilter());
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: false,
    }));
    await app.listen(config.port, '0.0.0.0');
    common_1.Logger.log(`RAG Eval Lab API listening on port ${config.port}`, 'Bootstrap');
}
void bootstrap();
//# sourceMappingURL=main.js.map
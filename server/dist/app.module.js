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
var AppModule_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const agent_module_1 = require("./agent/agent.module");
const corpus_1 = require("./corpus");
const database_module_1 = require("./database/database.module");
const database_service_1 = require("./database/database.service");
const eval_module_1 = require("./eval/eval.module");
const health_controller_1 = require("./health/health.controller");
const ingestion_module_1 = require("./ingestion/ingestion.module");
const ingestion_service_1 = require("./ingestion/ingestion.service");
const llm_module_1 = require("./llm/llm.module");
const retrieval_module_1 = require("./retrieval/retrieval.module");
const retrieval_service_1 = require("./retrieval/retrieval.service");
const rate_limit_middleware_1 = require("./common/rate-limit.middleware");
let AppModule = AppModule_1 = class AppModule {
    db;
    ingestion;
    retrieval;
    logger = new common_1.Logger(AppModule_1.name);
    constructor(db, ingestion, retrieval) {
        this.db = db;
        this.ingestion = ingestion;
        this.retrieval = retrieval;
    }
    configure(consumer) {
        consumer.apply(rate_limit_middleware_1.RateLimitMiddleware).forRoutes('*');
    }
    async onApplicationBootstrap() {
        const existing = await this.db.listDocuments();
        if (existing.length > 0) {
            const reindexed = await this.ingestion.reembedDocumentsIfProviderChanged();
            if (reindexed > 0)
                this.logger.log(`Re-embedded ${reindexed} document(s) for the active embedding provider.`);
            await this.retrieval.ensureIndex();
            return;
        }
        this.logger.log(`Seeding ${corpus_1.SEED_CORPUS.length} baseline engineering documents...`);
        for (const document of corpus_1.SEED_CORPUS) {
            await this.ingestion.ingestText({
                id: document.id,
                title: document.title,
                filename: `${document.id}.md`,
                mimeType: 'text/markdown',
                content: document.text,
                skipIfDuplicate: true,
            });
        }
        await this.retrieval.ensureIndex();
        // Evaluation is intentionally user-triggered. Running a full golden set during
        // startup can incur provider costs and make container readiness unpredictable.
    }
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = AppModule_1 = __decorate([
    (0, common_1.Module)({
        imports: [database_module_1.DatabaseModule, llm_module_1.LlmModule, ingestion_module_1.IngestionModule, retrieval_module_1.RetrievalModule, eval_module_1.EvalModule, agent_module_1.AgentModule],
        controllers: [health_controller_1.HealthController],
        providers: [rate_limit_middleware_1.RateLimitMiddleware],
    }),
    __metadata("design:paramtypes", [database_service_1.DatabaseService,
        ingestion_service_1.IngestionService,
        retrieval_service_1.RetrievalService])
], AppModule);
//# sourceMappingURL=app.module.js.map
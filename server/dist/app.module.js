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
const eval_service_1 = require("./eval/eval.service");
const health_controller_1 = require("./health/health.controller");
const ingestion_module_1 = require("./ingestion/ingestion.module");
const ingestion_service_1 = require("./ingestion/ingestion.service");
const llm_module_1 = require("./llm/llm.module");
const retrieval_module_1 = require("./retrieval/retrieval.module");
const retrieval_service_1 = require("./retrieval/retrieval.service");
let AppModule = AppModule_1 = class AppModule {
    db;
    ingestion;
    retrieval;
    evalService;
    logger = new common_1.Logger(AppModule_1.name);
    constructor(db, ingestion, retrieval, evalService) {
        this.db = db;
        this.ingestion = ingestion;
        this.retrieval = retrieval;
        this.evalService = evalService;
    }
    async onApplicationBootstrap() {
        const existing = await this.db.listDocuments();
        if (existing.length === 0) {
            this.logger.log(`Seeding ${corpus_1.SEED_CORPUS.length} baseline engineering documents...`);
            for (const d of corpus_1.SEED_CORPUS) {
                await this.ingestion.ingestText({
                    id: d.id,
                    title: d.title,
                    filename: `${d.id}.md`,
                    mimeType: 'text/markdown',
                    content: d.text,
                    skipIfDuplicate: true,
                });
            }
            await this.retrieval.ensureIndex();
        }
        const runs = await this.evalService.listRuns();
        if (runs.length === 0) {
            await this.evalService.runEvaluation({
                split: 'test',
                label: 'baseline-test-split',
                save: true,
            });
        }
    }
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = AppModule_1 = __decorate([
    (0, common_1.Module)({
        imports: [
            database_module_1.DatabaseModule,
            llm_module_1.LlmModule,
            ingestion_module_1.IngestionModule,
            retrieval_module_1.RetrievalModule,
            eval_module_1.EvalModule,
            agent_module_1.AgentModule,
        ],
        controllers: [health_controller_1.HealthController],
    }),
    __metadata("design:paramtypes", [database_service_1.DatabaseService,
        ingestion_service_1.IngestionService,
        retrieval_service_1.RetrievalService,
        eval_service_1.EvalService])
], AppModule);

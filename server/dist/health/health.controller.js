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
Object.defineProperty(exports, "__esModule", { value: true });
exports.HealthController = void 0;
const common_1 = require("@nestjs/common");
const database_service_1 = require("../database/database.service");
const llm_service_1 = require("../llm/llm.service");
const embedding_service_1 = require("../retrieval/embedding.service");
const reranker_service_1 = require("../retrieval/reranker.service");
let HealthController = class HealthController {
    db;
    llm;
    embedder;
    reranker;
    constructor(db, llm, embedder, reranker) {
        this.db = db;
        this.llm = llm;
        this.embedder = embedder;
        this.reranker = reranker;
    }
    async status() {
        const docs = await this.db.listDocuments();
        const chunks = await this.db.listChunks();
        return {
            ok: true,
            storage: this.db.getMode(),
            documentCount: docs.length,
            chunkCount: chunks.length,
            llm: this.llm.getModelInfo(),
            embedding: this.embedder.getProviderInfo(),
            reranker: this.reranker.getProviderInfo(),
            timestamp: new Date().toISOString(),
        };
    }
};
exports.HealthController = HealthController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], HealthController.prototype, "status", null);
exports.HealthController = HealthController = __decorate([
    (0, common_1.Controller)('api/health'),
    __metadata("design:paramtypes", [database_service_1.DatabaseService,
        llm_service_1.LlmService,
        embedding_service_1.EmbeddingService,
        reranker_service_1.RerankerService])
], HealthController);
//# sourceMappingURL=health.controller.js.map
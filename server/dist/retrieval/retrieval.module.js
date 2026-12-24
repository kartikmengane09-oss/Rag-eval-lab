"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RetrievalModule = void 0;
const common_1 = require("@nestjs/common");
const ingestion_module_1 = require("../ingestion/ingestion.module");
const llm_module_1 = require("../llm/llm.module");
const reranker_service_1 = require("./reranker.service");
const retrieval_controller_1 = require("./retrieval.controller");
const retrieval_service_1 = require("./retrieval.service");
let RetrievalModule = class RetrievalModule {
};
exports.RetrievalModule = RetrievalModule;
exports.RetrievalModule = RetrievalModule = __decorate([
    (0, common_1.Module)({
        imports: [ingestion_module_1.IngestionModule, llm_module_1.LlmModule],
        controllers: [retrieval_controller_1.RetrievalController],
        providers: [retrieval_service_1.RetrievalService, reranker_service_1.RerankerService],
        exports: [retrieval_service_1.RetrievalService, reranker_service_1.RerankerService],
    })
], RetrievalModule);
//# sourceMappingURL=retrieval.module.js.map
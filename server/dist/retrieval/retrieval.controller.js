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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RetrievalController = void 0;
const common_1 = require("@nestjs/common");
const llm_service_1 = require("../llm/llm.service");
const ask_dto_1 = require("./dto/ask.dto");
const retrieval_service_1 = require("./retrieval.service");
let RetrievalController = class RetrievalController {
    retrieval;
    llm;
    constructor(retrieval, llm) {
        this.retrieval = retrieval;
        this.llm = llm;
    }
    methods() {
        return this.retrieval.getMethods();
    }
    async ask(dto) {
        const method = dto.method ?? 'hybrid';
        const k = dto.k ?? 3;
        const searchRes = await this.retrieval.search(dto.q, method, k);
        const llmRes = await this.llm.generateAnswer(dto.q, searchRes.hits);
        return {
            method,
            q: dto.q,
            hits: searchRes.hits,
            answerable: searchRes.answerable,
            reason: searchRes.reason,
            answer: llmRes.answer,
            citations: llmRes.citations,
            mode: llmRes.mode,
            abstained: !searchRes.answerable || llmRes.abstained,
            latencyMs: +(searchRes.latencyMs + llmRes.latencyMs).toFixed(2),
            retrievalLatencyMs: searchRes.latencyMs,
            llmLatencyMs: llmRes.latencyMs,
            costUsd: +(searchRes.costUsd + llmRes.costUsd).toFixed(6),
            provider: searchRes.provider,
            injectionWarnings: llmRes.injectionWarnings,
        };
    }
    async compare(dto) {
        const k = dto.k ?? 3;
        const results = await Promise.all(ask_dto_1.RETRIEVAL_METHODS.map((method) => this.retrieval.search(dto.q, method, k)));
        return { q: dto.q, results };
    }
    async askStream(dto, res) {
        const method = dto.method ?? 'reranked';
        const k = dto.k ?? 4;
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        if (typeof res.flushHeaders === 'function')
            res.flushHeaders();
        const sendEvent = (event, data) => {
            res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };
        try {
            const searchRes = await this.retrieval.search(dto.q, method, k);
            sendEvent('hits', {
                method,
                hits: searchRes.hits,
                answerable: searchRes.answerable,
                reason: searchRes.reason,
                retrievalLatencyMs: searchRes.latencyMs,
                provider: searchRes.provider,
            });
            const llmRes = await this.llm.streamAnswer(dto.q, searchRes.hits, (token) => {
                sendEvent('token', { text: token });
            });
            sendEvent('done', {
                answer: llmRes.answer,
                mode: llmRes.mode,
                abstained: !searchRes.answerable || llmRes.abstained,
                citations: llmRes.citations,
                answerable: searchRes.answerable,
                reason: searchRes.reason,
                latencyMs: +(searchRes.latencyMs + llmRes.latencyMs).toFixed(2),
                costUsd: +(searchRes.costUsd + llmRes.costUsd).toFixed(6),
                injectionWarnings: llmRes.injectionWarnings,
            });
        }
        catch (err) {
            const message = err instanceof Error ? err.message : 'Stream failed';
            sendEvent('error', { message });
        }
        finally {
            res.end();
        }
    }
};
exports.RetrievalController = RetrievalController;
__decorate([
    (0, common_1.Get)('methods'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], RetrievalController.prototype, "methods", null);
__decorate([
    (0, common_1.Post)('ask'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ask_dto_1.AskDto]),
    __metadata("design:returntype", Promise)
], RetrievalController.prototype, "ask", null);
__decorate([
    (0, common_1.Post)('compare'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ask_dto_1.CompareDto]),
    __metadata("design:returntype", Promise)
], RetrievalController.prototype, "compare", null);
__decorate([
    (0, common_1.Post)('ask/stream'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ask_dto_1.AskDto, Object]),
    __metadata("design:returntype", Promise)
], RetrievalController.prototype, "askStream", null);
exports.RetrievalController = RetrievalController = __decorate([
    (0, common_1.Controller)('api'),
    __metadata("design:paramtypes", [retrieval_service_1.RetrievalService,
        llm_service_1.LlmService])
], RetrievalController);
//# sourceMappingURL=retrieval.controller.js.map
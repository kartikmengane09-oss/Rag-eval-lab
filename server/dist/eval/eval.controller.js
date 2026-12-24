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
exports.EvalController = exports.RunEvalDto = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const eval_service_1 = require("./eval.service");
class RunEvalDto {
    split;
    label;
    includeFaithfulness;
}
exports.RunEvalDto = RunEvalDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['tuning', 'test', 'heldout', 'all']),
    __metadata("design:type", String)
], RunEvalDto.prototype, "split", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], RunEvalDto.prototype, "label", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], RunEvalDto.prototype, "includeFaithfulness", void 0);
let EvalController = class EvalController {
    evalService;
    constructor(evalService) {
        this.evalService = evalService;
    }
    async getLatest(split) {
        const validSplit = split === 'tuning' || split === 'heldout' || split === 'all' ? split : 'test';
        const summary = await this.evalService.runEvaluation({ split: validSplit, save: false });
        return summary;
    }
    meta() {
        return this.evalService.getGoldenStats();
    }
    runs() {
        return this.evalService.listRuns();
    }
    run(dto) {
        return this.evalService.runEvaluation({
            split: dto.split ?? 'test',
            label: dto.label,
            save: true,
            includeFaithfulness: dto.includeFaithfulness,
        });
    }
};
exports.EvalController = EvalController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('split')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], EvalController.prototype, "getLatest", null);
__decorate([
    (0, common_1.Get)('meta'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], EvalController.prototype, "meta", null);
__decorate([
    (0, common_1.Get)('runs'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], EvalController.prototype, "runs", null);
__decorate([
    (0, common_1.Post)('run'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [RunEvalDto]),
    __metadata("design:returntype", void 0)
], EvalController.prototype, "run", null);
exports.EvalController = EvalController = __decorate([
    (0, common_1.Controller)('api/evals'),
    __metadata("design:paramtypes", [eval_service_1.EvalService])
], EvalController);
//# sourceMappingURL=eval.controller.js.map
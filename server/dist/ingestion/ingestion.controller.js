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
exports.IngestionController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const multer_1 = require("multer");
const config_1 = require("../common/config");
const ingest_dto_1 = require("./dto/ingest.dto");
const ingestion_service_1 = require("./ingestion.service");
const admin_key_guard_1 = require("../common/admin-key.guard");
let IngestionController = class IngestionController {
    ingestion;
    constructor(ingestion) {
        this.ingestion = ingestion;
    }
    list() {
        return this.ingestion.listDocuments();
    }
    getOne(id) {
        return this.ingestion.getDocument(id);
    }
    uploadJson(dto) {
        return this.ingestion.ingestText({
            id: dto.id,
            title: dto.title,
            filename: dto.filename,
            content: dto.content,
            chunkSize: dto.chunkSize,
            chunkOverlap: dto.chunkOverlap,
        });
    }
    uploadFile(file, options) {
        if (!file) {
            throw new common_1.BadRequestException('No file uploaded. Send multipart form-data with field name "file".');
        }
        return this.ingestion.ingestBuffer({
            buffer: file.buffer,
            filename: file.originalname,
            mimeType: file.mimetype,
            title: options.title,
            chunkSize: options.chunkSize,
            chunkOverlap: options.chunkOverlap,
        });
    }
    remove(id) {
        return this.ingestion.deleteDocument(id);
    }
};
exports.IngestionController = IngestionController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], IngestionController.prototype, "list", null);
__decorate([
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], IngestionController.prototype, "getOne", null);
__decorate([
    (0, common_1.Post)(),
    (0, common_1.UseGuards)(admin_key_guard_1.AdminKeyGuard),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ingest_dto_1.UploadTextDto]),
    __metadata("design:returntype", void 0)
], IngestionController.prototype, "uploadJson", null);
__decorate([
    (0, common_1.Post)('upload'),
    (0, common_1.UseGuards)(admin_key_guard_1.AdminKeyGuard),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', {
        storage: (0, multer_1.memoryStorage)(),
        limits: { fileSize: (0, config_1.loadConfig)().maxUploadBytes },
    })),
    __param(0, (0, common_1.UploadedFile)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, ingest_dto_1.UploadFileOptionsDto]),
    __metadata("design:returntype", void 0)
], IngestionController.prototype, "uploadFile", null);
__decorate([
    (0, common_1.Delete)(':id'),
    (0, common_1.UseGuards)(admin_key_guard_1.AdminKeyGuard),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], IngestionController.prototype, "remove", null);
exports.IngestionController = IngestionController = __decorate([
    (0, common_1.Controller)('api/documents'),
    __metadata("design:paramtypes", [ingestion_service_1.IngestionService])
], IngestionController);
//# sourceMappingURL=ingestion.controller.js.map
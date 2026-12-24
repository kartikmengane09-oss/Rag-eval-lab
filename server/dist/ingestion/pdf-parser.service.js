"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfParserService = void 0;
const common_1 = require("@nestjs/common");
const path = __importStar(require("path"));
const ALLOWED_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.pdf']);
let PdfParserService = class PdfParserService {
    async extractText(buffer, filename, mimeType) {
        if (!buffer || buffer.length === 0) {
            throw new common_1.BadRequestException('Uploaded file is empty.');
        }
        const ext = path.extname(filename || '').toLowerCase();
        const isPdf = ext === '.pdf' || mimeType === 'application/pdf';
        const isMd = ext === '.md' || ext === '.markdown' || mimeType === 'text/markdown';
        const isTxt = ext === '.txt' || mimeType === 'text/plain';
        if (!isPdf && !isMd && !isTxt && !ALLOWED_EXTENSIONS.has(ext)) {
            throw new common_1.BadRequestException('Unsupported file type. Allowed formats: .md, .txt, .pdf');
        }
        if (isPdf) {
            try {
                // pdf-parse v1 exports a function; handle CJS/ESM interop cleanly.
                // eslint-disable-next-line @typescript-eslint/no-var-requires
                const pdfParseModule = require('pdf-parse');
                const parser = typeof pdfParseModule === 'function' ? pdfParseModule : pdfParseModule.default;
                if (typeof parser !== 'function') {
                    throw new Error('pdf-parse module did not export a callable parser');
                }
                const parsed = await parser(buffer);
                const text = (parsed?.text ?? '').trim();
                if (!text) {
                    throw new common_1.BadRequestException('PDF contains no extractable text.');
                }
                return { text, detectedMime: 'application/pdf' };
            }
            catch (err) {
                if (err instanceof common_1.BadRequestException)
                    throw err;
                const msg = err instanceof Error ? err.message : 'Unknown error';
                throw new common_1.BadRequestException(`Failed to parse PDF file: ${msg}`);
            }
        }
        const text = buffer.toString('utf8').trim();
        if (!text) {
            throw new common_1.BadRequestException('Document contains no readable text.');
        }
        return {
            text,
            detectedMime: isMd ? 'text/markdown' : 'text/plain',
        };
    }
};
exports.PdfParserService = PdfParserService;
exports.PdfParserService = PdfParserService = __decorate([
    (0, common_1.Injectable)()
], PdfParserService);
//# sourceMappingURL=pdf-parser.service.js.map
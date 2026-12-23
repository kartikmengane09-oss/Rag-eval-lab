import { BadRequestException, Injectable } from '@nestjs/common';
import * as path from 'path';

const ALLOWED_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.pdf']);

export interface ExtractedDocument {
  text: string;
  detectedMime: string;
}

@Injectable()
export class PdfParserService {
  async extractText(
    buffer: Buffer,
    filename: string,
    mimeType?: string,
  ): Promise<ExtractedDocument> {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty.');
    }

    const ext = path.extname(filename || '').toLowerCase();
    const isPdf = ext === '.pdf' || mimeType === 'application/pdf';
    const isMd = ext === '.md' || ext === '.markdown' || mimeType === 'text/markdown';
    const isTxt = ext === '.txt' || mimeType === 'text/plain';

    if (!isPdf && !isMd && !isTxt && !ALLOWED_EXTENSIONS.has(ext)) {
      throw new BadRequestException('Unsupported file type. Allowed formats: .md, .txt, .pdf');
    }

    if (isPdf) {
      try {
        // pdf-parse v1 exports a function; handle CJS/ESM interop cleanly.
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const pdfParseModule = require('pdf-parse') as
          | ((buf: Buffer) => Promise<{ text?: string }>)
          | { default?: (buf: Buffer) => Promise<{ text?: string }> };
        const parser =
          typeof pdfParseModule === 'function' ? pdfParseModule : pdfParseModule.default;
        if (typeof parser !== 'function') {
          throw new Error('pdf-parse module did not export a callable parser');
        }
        const parsed = await parser(buffer);
        const text = (parsed?.text ?? '').trim();
        if (!text) {
          throw new BadRequestException('PDF contains no extractable text.');
        }
        return { text, detectedMime: 'application/pdf' };
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        const msg = err instanceof Error ? err.message : 'Unknown error';
        throw new BadRequestException(`Failed to parse PDF file: ${msg}`);
      }
    }

    const text = buffer.toString('utf8').trim();
    if (!text) {
      throw new BadRequestException('Document contains no readable text.');
    }
    return {
      text,
      detectedMime: isMd ? 'text/markdown' : 'text/plain',
    };
  }
}

import { BadRequestException, Injectable } from '@nestjs/common';

export interface TextChunk {
  index: number;
  text: string;
  charStart: number;
  charEnd: number;
}

@Injectable()
export class ChunkerService {
  chunk(rawText: string, chunkSize = 400, chunkOverlap = 80): TextChunk[] {
    if (!Number.isFinite(chunkSize) || chunkSize < 20 || chunkSize > 10000) {
      throw new BadRequestException('chunkSize must be between 20 and 10000 characters');
    }
    if (!Number.isFinite(chunkOverlap) || chunkOverlap < 0 || chunkOverlap >= chunkSize) {
      throw new BadRequestException('chunkOverlap must be >= 0 and strictly less than chunkSize');
    }

    const normalized = rawText.replace(/\r\n/g, '\n').trim();
    if (!normalized) return [];

    if (normalized.length <= chunkSize) {
      return [{ index: 0, text: normalized, charStart: 0, charEnd: normalized.length }];
    }

    const chunks: TextChunk[] = [];
    const step = chunkSize - chunkOverlap;
    let start = 0;
    let index = 0;

    while (start < normalized.length) {
      let end = Math.min(start + chunkSize, normalized.length);

      // Prefer breaking on paragraph/sentence/whitespace boundary when not at EOF.
      if (end < normalized.length) {
        const windowStart = Math.max(start + Math.floor(chunkSize * 0.5), start + 1);
        const slice = normalized.slice(windowStart, end);
        const paraBreak = slice.lastIndexOf('\n\n');
        const sentBreak = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('.\n'));
        const spaceBreak = slice.lastIndexOf(' ');

        if (paraBreak >= 0) {
          end = windowStart + paraBreak;
        } else if (sentBreak >= 0) {
          end = windowStart + sentBreak + 1;
        } else if (spaceBreak >= 0) {
          end = windowStart + spaceBreak;
        }
      }

      const text = normalized.slice(start, end).trim();
      if (text) {
        chunks.push({ index: index++, text, charStart: start, charEnd: end });
      }

      if (end >= normalized.length) break;

      const nextStart = Math.max(end - chunkOverlap, start + Math.max(1, Math.min(step, 10)));
      start = nextStart > start ? nextStart : end;
    }

    return chunks;
  }
}

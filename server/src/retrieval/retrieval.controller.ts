import type { AskResponse } from '@rag-eval/contracts';
import { Body, Controller, Get, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { LlmService } from '../llm/llm.service';
import { AskDto, CompareDto, RETRIEVAL_METHODS } from './dto/ask.dto';
import { RetrievalService } from './retrieval.service';

@Controller('api')
export class RetrievalController {
  constructor(
    private readonly retrieval: RetrievalService,
    private readonly llm: LlmService,
  ) {}

  @Get('methods')
  methods() {
    return this.retrieval.getMethods();
  }

  @Post('ask')
  async ask(@Body() dto: AskDto): Promise<AskResponse> {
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

  @Post('compare')
  async compare(@Body() dto: CompareDto) {
    const k = dto.k ?? 3;
    const results = await Promise.all(
      RETRIEVAL_METHODS.map((method) => this.retrieval.search(dto.q, method, k)),
    );
    return { q: dto.q, results };
  }

  @Post('ask/stream')
  async askStream(@Body() dto: AskDto, @Res() res: Response): Promise<void> {
    const method = dto.method ?? 'reranked';
    const k = dto.k ?? 4;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const sendEvent = (event: string, data: unknown) => {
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
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Stream failed';
      sendEvent('error', { message });
    } finally {
      res.end();
    }
  }
}

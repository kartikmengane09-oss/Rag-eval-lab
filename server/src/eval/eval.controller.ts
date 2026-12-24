import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { EvalService, EvalSplit } from './eval.service';

export class RunEvalDto {
  @IsOptional()
  @IsIn(['tuning', 'test', 'heldout', 'all'])
  split?: EvalSplit;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsBoolean()
  includeFaithfulness?: boolean;
}

@Controller('api/evals')
export class EvalController {
  constructor(private readonly evalService: EvalService) {}

  @Get()
  async getLatest(@Query('split') split?: string) {
    const validSplit: EvalSplit = split === 'tuning' || split === 'heldout' || split === 'all' ? split : 'test';
    const summary = await this.evalService.runEvaluation({ split: validSplit, save: false });
    return summary;
  }

  @Get('meta')
  meta() {
    return this.evalService.getGoldenStats();
  }

  @Get('runs')
  runs() {
    return this.evalService.listRuns();
  }

  @Post('run')
  run(@Body() dto: RunEvalDto) {
    return this.evalService.runEvaluation({
      split: dto.split ?? 'test',
      label: dto.label,
      save: true,
      includeFaithfulness: dto.includeFaithfulness,
    });
  }
}

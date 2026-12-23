import { Body, Controller, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { RETRIEVAL_METHODS, RetrievalMethod } from '../retrieval/dto/ask.dto';
import { AgentService } from './agent.service';

export class AgentAskDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  q!: string;

  @IsOptional()
  @IsIn(RETRIEVAL_METHODS)
  method?: RetrievalMethod;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(8)
  maxSteps?: number;
}

@Controller('api/agent')
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Post('ask')
  ask(@Body() dto: AgentAskDto) {
    return this.agent.run(dto.q, {
      method: dto.method ?? 'reranked',
      maxSteps: dto.maxSteps,
    });
  }
}

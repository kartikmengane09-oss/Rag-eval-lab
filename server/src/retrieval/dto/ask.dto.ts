import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export const RETRIEVAL_METHODS = ['bm25', 'trigram', 'hybrid', 'embedding', 'reranked'] as const;
export type RetrievalMethod = (typeof RETRIEVAL_METHODS)[number];

export class AskDto {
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
  @Max(10)
  k?: number;
}

export class CompareDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  q!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  k?: number;
}

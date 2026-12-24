import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class ChunkOptionsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(10000)
  chunkSize?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(5000)
  chunkOverlap?: number;
}

export class UploadTextDto extends ChunkOptionsDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  id?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  filename!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500000)
  content!: string;
}

export class UploadFileOptionsDto extends ChunkOptionsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}

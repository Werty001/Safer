import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export const HIERARCHY = ['elimination', 'substitution', 'engineering', 'administrative', 'ppe'] as const;
const CODE = /^[a-z0-9_]{2,60}$/;

export class ControlDto {
  @IsIn(HIERARCHY) hierarchy!: string;
  @IsString() @MinLength(1) @MaxLength(500) description_es!: string;
  @IsOptional() @IsString() @MaxLength(60) ppe_item_type_code?: string;
  @IsOptional() @IsString() @MaxLength(60) course_code?: string;
}

export class CreateHazardDto {
  @Matches(CODE) code!: string;
  @IsString() @MaxLength(60) category_code!: string;
  @IsString() @MinLength(1) @MaxLength(200) name_es!: string;
  @IsOptional() @IsString() @MaxLength(1000) description_es?: string;
  @IsOptional() @IsString() @MaxLength(1000) typical_consequences_es?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => ControlDto) controls?: ControlDto[];
}

export class UpdateHazardDto {
  @IsOptional() @IsString() @MaxLength(60) category_code?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name_es?: string;
  @IsOptional() @IsString() @MaxLength(1000) description_es?: string;
  @IsOptional() @IsString() @MaxLength(1000) typical_consequences_es?: string;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class UpdateControlDto {
  @IsOptional() @IsIn(HIERARCHY) hierarchy?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(500) description_es?: string;
  @IsOptional() @IsString() @MaxLength(60) ppe_item_type_code?: string;
  @IsOptional() @IsString() @MaxLength(60) course_code?: string;
}

export class ApplyPackDto {
  @Matches(CODE) industry_code!: string;
  @IsOptional() @IsBoolean() dry_run?: boolean;
}

export class LibraryHazardsQuery {
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}


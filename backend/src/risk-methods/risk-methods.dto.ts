import { IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';

export class CreateRiskMethodDto {
  @IsString() @MinLength(1) @MaxLength(100) name_es!: string;
  @IsOptional() @IsUUID() copy_from?: string;
  @IsOptional() @IsObject() definition?: Record<string, unknown>;
}

export class UpdateRiskMethodDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) name_es?: string;
  @IsObject() definition!: Record<string, unknown>;
}

export class SetCompanyMethodDto {
  @IsUUID() risk_method_id!: string;
}

export class ScoreDto {
  @IsObject() factors!: Record<string, unknown>;
  @IsOptional() @IsInt() @Min(1) version?: number;
}

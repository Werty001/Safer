import { IsBoolean, IsDateString, IsIn, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, IsInt, Max, Min } from 'class-validator';

export const SCOPE_TYPES = ['risk_profile', 'site', 'area', 'field_work'] as const;
export const HIERARCHY = ['elimination', 'substitution', 'engineering', 'administrative', 'ppe'] as const;
export const STATUSES = ['draft', 'approved', 'superseded'] as const;

export class CreateRiskProfileDto {
  @Matches(/^[a-z0-9_]{2,60}$/) code!: string;
  @IsString() @MinLength(1) @MaxLength(150) name_es!: string;
  @IsOptional() @IsString() @MaxLength(1000) description_es?: string;
}

export class UpdateRiskProfileDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(150) name_es?: string;
  @IsOptional() @IsString() @MaxLength(1000) description_es?: string;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class ProfileHazardDto {
  @IsUUID() hazard_id!: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) default_probability?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) default_severity?: number;
}

export class CreateAssessmentDto {
  @IsIn(SCOPE_TYPES) scope_type!: string;
  @IsUUID() scope_id!: string;
  @IsUUID() hazard_id!: string;
  @IsOptional() @IsString() @MaxLength(500) activity_es?: string;
  @IsObject() factors!: Record<string, unknown>;
  @IsOptional() @IsObject() residual_factors?: Record<string, unknown> | null;
  @IsOptional() @IsDateString() review_due?: string;
}

/** Scope and hazard never change: assess the hazard again somewhere else instead. */
export class UpdateAssessmentDto {
  @IsOptional() @IsString() @MaxLength(500) activity_es?: string;
  @IsOptional() @IsObject() factors?: Record<string, unknown>;
  @IsOptional() @IsObject() residual_factors?: Record<string, unknown> | null;
  @IsOptional() @IsDateString() review_due?: string;
}

export class AssessmentsQuery {
  @IsOptional() @IsIn(SCOPE_TYPES) scope_type?: string;
  @IsOptional() @IsUUID() scope_id?: string;
  @IsOptional() @IsString() @MaxLength(60) level?: string;
  @IsOptional() @IsIn(STATUSES) status?: string;
  @IsOptional() @IsUUID() hazard_id?: string;
}

export class RiskMapQuery {
  @IsOptional() @IsIn(SCOPE_TYPES) scope_type?: string;
  @IsOptional() @IsUUID() scope_id?: string;
}

export class CreateAssessmentControlDto {
  @IsIn(HIERARCHY) hierarchy!: string;
  @IsString() @MinLength(1) @MaxLength(500) description_es!: string;
  @IsOptional() @IsUUID() ppe_item_type_id?: string;
  @IsOptional() @IsUUID() course_id?: string;
  @IsOptional() @IsString() @MaxLength(60) requires_permit_type?: string;
  @IsOptional() @IsString() @MaxLength(500) verification_es?: string;
  @IsOptional() @IsIn(['planned', 'in_place']) status?: string;
  @IsOptional() @IsUUID() owner_user_id?: string;
  @IsOptional() @IsDateString() due_date?: string;
}

export class UpdateAssessmentControlDto {
  @IsOptional() @IsIn(HIERARCHY) hierarchy?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(500) description_es?: string;
  @IsOptional() @IsUUID() ppe_item_type_id?: string | null;
  @IsOptional() @IsUUID() course_id?: string | null;
  @IsOptional() @IsString() @MaxLength(60) requires_permit_type?: string | null;
  @IsOptional() @IsString() @MaxLength(500) verification_es?: string;
  @IsOptional() @IsIn(['planned', 'in_place']) status?: string;
  @IsOptional() @IsUUID() owner_user_id?: string | null;
  @IsOptional() @IsDateString() due_date?: string | null;
}

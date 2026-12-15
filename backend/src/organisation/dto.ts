import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { IsCalendarDate, IsGeoJson } from './geo';


export class CreateCompanyDto {
  @IsString() @MinLength(1) @MaxLength(200) legal_name!: string;
  @IsString() @MinLength(1) @MaxLength(20) tax_id!: string;
  @IsOptional() @IsString() @MaxLength(50) industry_code?: string;
  @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
}

export class UpdateCompanyDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) legal_name?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20) tax_id?: string;
  @IsOptional() @IsString() @MaxLength(50) industry_code?: string;
  @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
}

export class CreateSiteDto {
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(50) code?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsGeoJson('Point') location?: object;
  @IsOptional() @IsGeoJson('Polygon') boundary?: object;
}

export class UpdateSiteDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(50) code?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  /** `null` clears the position. */
  @ValidateIf((_o, v) => v !== null) @IsOptional() @IsGeoJson('Point') location?: object | null;
  @ValidateIf((_o, v) => v !== null) @IsOptional() @IsGeoJson('Polygon') boundary?: object | null;
}

export class CreateAreaDto {
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(50) code?: string;
  @IsOptional() @IsUUID() parent_area_id?: string;
}

export const FIELD_WORK_STATUSES = ['planned', 'active', 'suspended', 'closed'] as const;

export class CreateFieldWorkDto {
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(50) code?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(100) work_type?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsUUID() site_id?: string;
  @IsOptional() @IsGeoJson('Point') location?: object;
  @IsOptional() @IsGeoJson('Polygon') boundary?: object;
  @IsCalendarDate() start_date!: string;
  @IsCalendarDate() planned_end_date!: string;
  /** A new field work starts planned or active. */
  @IsOptional() @IsIn(['planned', 'active']) status?: 'planned' | 'active';
}

export class UpdateFieldWorkDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(50) code?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(100) work_type?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @ValidateIf((_o, v) => v !== null) @IsOptional() @IsUUID() site_id?: string | null;
  @ValidateIf((_o, v) => v !== null) @IsOptional() @IsGeoJson('Point') location?: object | null;
  @ValidateIf((_o, v) => v !== null) @IsOptional() @IsGeoJson('Polygon') boundary?: object | null;
  @IsOptional() @IsCalendarDate() start_date?: string;
  @IsOptional() @IsCalendarDate() planned_end_date?: string;
  /** `closed` is only reachable through POST /field-works/:id/close. */
  @IsOptional() @IsIn(['planned', 'active', 'suspended']) status?: 'planned' | 'active' | 'suspended';
}

export class CloseFieldWorkDto {
  @IsOptional() @IsCalendarDate() actual_end_date?: string;
}

export class FieldWorkQuery {
  @IsOptional() @IsIn(FIELD_WORK_STATUSES) status?: string;
  @IsOptional() @IsUUID() site_id?: string;
  @IsOptional() @IsCalendarDate() active_on?: string;
  @IsOptional() @IsString() bbox?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) include_archived?: boolean;
}

export class ArchivedQuery {
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) include_archived?: boolean;
}

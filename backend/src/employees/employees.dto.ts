import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateEmployeeDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) first_name!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) last_name!: string;
  @IsString() @MaxLength(20) cuil!: string;
  @IsOptional() @IsString() @MaxLength(20) national_id?: string;
  @IsOptional() @IsString() @MaxLength(40) employee_number?: string;
  @IsOptional() @Matches(DATE) birth_date?: string;
  @IsOptional() @Matches(DATE) hire_date?: string;
  @IsOptional() @IsString() @MaxLength(120) job_title?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  /** Ignored for a contractor administrator: their employees always belong to their own contractor. */
  @IsOptional() @IsUUID() contractor_company_id?: string;
}

export class UpdateEmployeeDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) first_name?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) last_name?: string;
  @IsOptional() @IsString() @MaxLength(20) cuil?: string;
  @IsOptional() @IsString() @MaxLength(20) national_id?: string;
  @IsOptional() @IsString() @MaxLength(40) employee_number?: string;
  @IsOptional() @Matches(DATE) birth_date?: string;
  @IsOptional() @Matches(DATE) hire_date?: string;
  @IsOptional() @IsString() @MaxLength(120) job_title?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsIn(['active', 'leave']) status?: 'active' | 'leave';
}

export class EmployeeQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() risk_profile_id?: string;
  @IsOptional() @IsUUID() site_id?: string;
  @IsOptional() @IsUUID() field_work_id?: string;
  @IsOptional() @IsUUID() contractor_company_id?: string;
  @IsOptional() @IsIn(['true', 'false']) own_only?: string;
  @IsOptional() @IsIn(['active', 'leave', 'terminated', 'all']) status?: string;
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(0) offset?: number;
}

export class AssignRiskProfileDto {
  @IsUUID() risk_profile_id!: string;
  @Matches(DATE) from!: string;
}

export class EndRiskProfileDto {
  @Matches(DATE) to!: string;
}

export class AddWorkplaceDto {
  @IsOptional() @IsUUID() site_id?: string;
  @IsOptional() @IsUUID() field_work_id?: string;
  @Matches(DATE) from!: string;
  @IsOptional() @Matches(DATE) to?: string;
}

export class TerminateEmployeeDto {
  @IsOptional() @Matches(DATE) termination_date?: string;
}

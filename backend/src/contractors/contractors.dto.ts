import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateContractorDto {
  @IsString() @MinLength(1) @MaxLength(200) legal_name!: string;
  @IsString() @MinLength(1) @MaxLength(20) tax_id!: string;
  @IsOptional() @IsEmail() @MaxLength(254) contact_email?: string;
  @IsOptional() @IsString() @MaxLength(120) art_insurer?: string;
  @IsOptional() @IsString() @MaxLength(60) art_policy_number?: string;
  @IsOptional() @Matches(DATE) art_policy_valid_until?: string;
}

export class UpdateContractorDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) legal_name?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20) tax_id?: string;
  @IsOptional() @IsEmail() @MaxLength(254) contact_email?: string;
  @IsOptional() @IsString() @MaxLength(120) art_insurer?: string;
  @IsOptional() @IsString() @MaxLength(60) art_policy_number?: string;
  @IsOptional() @Matches(DATE) art_policy_valid_until?: string;
}

export class ApproveContractorDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class BlockContractorDto {
  @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}

export class InviteContractorAdminDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(120) display_name!: string;
}

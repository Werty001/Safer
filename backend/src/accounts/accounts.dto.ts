import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf, ValidateNested } from 'class-validator';

export class FirstCompanyDto {
  @IsString() @MinLength(1) @MaxLength(200) legal_name!: string;
  @IsString() @MinLength(1) @MaxLength(20) tax_id!: string;
  @IsOptional() @IsString() @MaxLength(50) industry_code?: string;
}

export class CreateAccountDto {
  @IsIn(['company', 'consultancy']) kind!: 'company' | 'consultancy';
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
  @IsEmail() @MaxLength(254) admin_email!: string;
  @IsString() @MinLength(1) @MaxLength(120) admin_name!: string;
  /** Required for an account of kind `company`: the single company of the account. */
  @ValidateIf((o: CreateAccountDto) => o.kind === 'company')
  @ValidateNested()
  @Type(() => FirstCompanyDto)
  company?: FirstCompanyDto;
}

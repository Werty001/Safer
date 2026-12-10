import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(200) password!: string;
  @IsOptional() @IsString() @MaxLength(20) totp_code?: string;
  @IsOptional() @IsString() @MaxLength(20) recovery_code?: string;
  /** `browser` (the admin panel: httpOnly cookies) or `app` (the field app: tokens in the body). */
  @IsOptional() @IsIn(['browser', 'app']) client?: 'browser' | 'app';
}

export class RefreshDto {
  @IsOptional() @IsIn(['browser', 'app']) client?: 'browser' | 'app';
  @IsOptional() @IsString() @MaxLength(200) refresh_token?: string;
}

export class ForgotPasswordDto {
  @IsEmail() @MaxLength(254) email!: string;
}

export class ResetPasswordDto {
  @IsString() @MinLength(10) @MaxLength(200) token!: string;
  @IsString() @MaxLength(200) password!: string;
}

export class TwoFactorCodeDto {
  @IsString() @MinLength(6) @MaxLength(20) code!: string;
}

export class DisableTwoFactorDto {
  @IsString() @MaxLength(200) password!: string;
  @IsString() @MinLength(6) @MaxLength(20) code!: string;
}

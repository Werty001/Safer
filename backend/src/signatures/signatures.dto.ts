import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class GeoDto {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @IsNumber() @Min(0) accuracy_m?: number;
}

export class SignDto {
  @IsIn(['employee', 'user']) signer_type!: 'employee' | 'user';
  @IsOptional() @IsUUID() employee_id?: string;
  @IsIn(['drawn', 'pin', 'drawn_pin', 'firma_digital']) method!: 'drawn' | 'pin' | 'drawn_pin' | 'firma_digital';
  /** The exact record being signed; the server stores its hash. */
  @IsObject() payload!: Record<string, unknown>;
  @IsString() @MinLength(3) @MaxLength(500) statement_es!: string;
  @IsOptional() @IsString() @MaxLength(60) subject_type?: string;
  @IsOptional() @IsUUID() subject_id?: string;
  @IsOptional() @IsObject() stroke_data?: Record<string, unknown>;
  /** PNG of the stroke, base64. */
  @IsOptional() @IsString() @MaxLength(700_000) image_png_base64?: string;
  @IsOptional() @IsString() @MaxLength(80) device_id?: string;
  @IsOptional() @IsString() @MaxLength(40) app_version?: string;
  /** The time on the device: kept as is for signatures made offline. */
  @IsOptional() @IsString() client_signed_at?: string;
  @IsOptional() @ValidateNested() @Type(() => GeoDto) geo?: GeoDto;
}

export class VerifyPayloadDto {
  @IsObject() payload!: Record<string, unknown>;
}

export class ProfessionalRegistrationDto {
  @IsString() @MaxLength(60) registration!: string;
}

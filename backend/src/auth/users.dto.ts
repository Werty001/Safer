import { ArrayMaxSize, IsArray, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class InviteUserDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(120) display_name!: string;
  @IsString() @MaxLength(80) role_id!: string;
  @IsOptional() @IsString() @MaxLength(30) national_id?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
}

export class ChangeRoleDto {
  @IsString() @MaxLength(80) role_id!: string;
}

export class CreateRoleDto {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) permissions!: string[];
}

export class UpdateRoleDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) permissions?: string[];
}

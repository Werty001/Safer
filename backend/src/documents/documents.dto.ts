import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class DocumentsQuery {
  @IsOptional() @IsString() @MaxLength(60) kind?: string;
  @IsOptional() @IsString() @MaxLength(60) subject_type?: string;
  @IsOptional() @IsUUID() subject_id?: string;
}

export class VoidDocumentDto {
  @IsString() @MinLength(3) @MaxLength(500) reason!: string;
}


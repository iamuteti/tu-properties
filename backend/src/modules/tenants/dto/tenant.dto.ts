import { TenantStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class TenantEmergencyContactDto {
  @IsString() contactName!: string;
  @IsOptional() @IsString() relationship?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
}

/**
 * The columns a client may write. Organization, account number, code and every
 * relation are server-owned and are stripped by the global ValidationPipe.
 */
class TenantFieldsDto {
  @IsOptional() @IsString() tenantType?: string;
  @IsOptional() @IsString() otherNames?: string;
  @IsOptional() @IsString() gender?: string;
  @IsOptional() @IsEnum(TenantStatus) status?: TenantStatus;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() town?: string;
  @IsOptional() @IsBoolean() sendMobileNumber?: boolean;
  @IsOptional() @IsString() idNoRegNo?: string;
  @IsOptional() @IsString() taxPin?: string;
  @IsOptional() @IsString() postalAddress?: string;
  @IsOptional() @IsString() postalCode?: string;
  @IsOptional() @IsString() country?: string;
  @IsOptional() @IsString() photoUrl?: string;
}

export class CreateTenantDto extends TenantFieldsDto {
  @IsString() @MinLength(1) surname!: string;
  @IsString() @MinLength(1) phone!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TenantEmergencyContactDto)
  emergencyContacts?: TenantEmergencyContactDto[];
}

export class UpdateTenantDto extends TenantFieldsDto {
  @IsOptional() @IsString() @MinLength(1) surname?: string;
  @IsOptional() @IsString() @MinLength(1) phone?: string;
}

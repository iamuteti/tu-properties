import { PaymentMethod, PaymentType } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Reversal state, applied amount, organization and recorder are server-owned;
 * the global ValidationPipe strips them along with any nested relation write.
 */
export class CreatePaymentDto {
  @IsOptional() @IsString() invoiceId?: string;
  @IsOptional() @IsString() agreementId?: string;
  @IsOptional() @IsString() receiptId?: string;
  @IsOptional() @IsDateString() paymentDate?: string;
  @Type(() => Number) @IsNumber() @IsPositive() amount!: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @Type(() => Number) @IsNumber() spotRate?: number;
  @IsEnum(PaymentMethod) paymentMethod!: PaymentMethod;
  @IsOptional() @IsString() paymentReference?: string;
  @IsOptional() @IsString() payee?: string;
  @IsOptional() @IsString() paidFrom?: string;
  @IsOptional() @IsString() paidTo?: string;
  @IsOptional() @IsEnum(PaymentType) paymentType?: PaymentType;
  @IsOptional() @IsString() chequeNumber?: string;
  @IsOptional() @IsDateString() chequeDate?: string;
  @IsOptional() @IsString() mpesaReceiptNumber?: string;
  @IsOptional() @IsString() mpesaPhoneNumber?: string;
  @IsOptional() @IsString() notes?: string;
}

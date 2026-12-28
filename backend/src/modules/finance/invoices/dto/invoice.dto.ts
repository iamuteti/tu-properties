import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/*
 * What an invoice has been paid is derived from payments, credits and credit
 * notes (`invoice-settlement.ts`), so `paidAmount` and `balanceAmount` appear on
 * neither DTO and the global ValidationPipe strips them.
 */

export class InvoiceItemDto {
  @IsOptional() @IsString() revenueExpenseItem?: string;
  @IsOptional() @IsString() particular?: string;
  @IsOptional() @IsString() incomeAccount?: string;
  @IsOptional() @Type(() => Number) @IsNumber() unitCost?: number;
  @IsOptional() @Type(() => Number) @IsNumber() qty?: number;
  @IsOptional() @Type(() => Number) @IsNumber() taxRate?: number;
  @IsOptional() @Type(() => Number) @IsNumber() taxAmount?: number;
  @IsOptional() @Type(() => Number) @IsNumber() lineTotal?: number;
  @IsOptional() @IsString() className?: string;
}

export class CreateInvoiceDto {
  @IsOptional() @IsString() invoiceNumber?: string;
  @IsOptional() @IsString() landlordId?: string;
  @IsOptional() @IsString() agreementId?: string;
  @IsString() transactionClass!: string;
  @IsOptional() @IsString() acReceivable?: string;
  @IsOptional() @IsString() billTo?: string;
  @IsDateString() issueDate!: string;
  @IsDateString() dueDate!: string;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @Type(() => Number) @IsNumber() spotRate?: number;
  @IsOptional() @IsString() lpoNumber?: string;
  @IsOptional() @IsBoolean() signOnEfims?: boolean;
  @IsOptional() @IsString() paymentInfo?: string;
  @IsOptional() @IsString() termsConditions?: string;
  @IsOptional() @IsString() memo?: string;
  @Type(() => Number) @IsNumber() amount!: number;
  @IsOptional() @Type(() => Number) @IsNumber() vatAmount?: number;
  @Type(() => Number) @IsNumber() totalAmount!: number;
  @IsOptional() @IsBoolean() calculateTax?: boolean;
  @IsOptional() @IsBoolean() taxInclusive?: boolean;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  invoiceItems?: InvoiceItemDto[];
}

/**
 * The amounts of an issued invoice are already in the ledger, so they cannot be
 * edited: cancel it and raise a new one. The only status a person sets is
 * CANCELLED; the others follow from what has been settled.
 */
export class UpdateInvoiceDto {
  @IsOptional() @IsString() landlordId?: string;
  @IsOptional() @IsString() agreementId?: string;
  @IsOptional() @IsString() transactionClass?: string;
  @IsOptional() @IsString() acReceivable?: string;
  @IsOptional() @IsString() billTo?: string;
  @IsOptional() @IsDateString() issueDate?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @Type(() => Number) @IsNumber() spotRate?: number;
  @IsOptional() @IsString() lpoNumber?: string;
  @IsOptional() @IsBoolean() signOnEfims?: boolean;
  @IsOptional() @IsString() paymentInfo?: string;
  @IsOptional() @IsString() termsConditions?: string;
  @IsOptional() @IsString() memo?: string;
  @IsOptional()
  @IsIn(['CANCELLED'], {
    message:
      'An invoice can only be cancelled by hand. Record a payment or credit to settle it.',
  })
  status?: 'CANCELLED';
}

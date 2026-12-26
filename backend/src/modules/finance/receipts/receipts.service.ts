import {
  assertPositiveAmount,
  assertUnusedMpesaCodes,
  lockRows,
} from '../money-guards';
import { reversePaymentWithin } from '../payment-reversal';
import { assertOwnReferences } from '@/common/tenant-references';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { assertTenantRecord, requireRecord } from '@/common/utils';
import { DIRECT_REMIT_METHOD } from '@/common/contants';
import { AccountingService } from '../accounting/accounting.service';
import { CreditsService } from '../credits/credits.service';
import { allocateToInvoice } from '../invoice-allocation';
import { withheldOn } from '../tax/withheld';
import { syncInvoiceSettlement } from '../invoice-settlement';
import { CustomerCreditSource, JournalEntrySource } from '@prisma/client';

@Injectable()
export class ReceiptsService {
  constructor(
    private prisma: PrismaService,
    private accountingService: AccountingService,
    private creditsService: CreditsService,
  ) {}

  private round2(value: number): number {
    return Math.round(value * 100) / 100;
  }

  // Generate receipt number
  private generateReceiptNumber(): string {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const random = Math.floor(Math.random() * 10000)
      .toString()
      .padStart(4, '0');
    return `REC-${year}${month}-${random}`;
  }

  async create(
    data: {
      receiptId?: string;
      receiptType?: 'ApplyToInvoice' | 'CashReceipt';
      receiptCategory?: 'Rent' | 'General';
      receivedFrom: string;
      paymentMethod:
        | 'CASH'
        | 'BANK_TRANSFER'
        | 'CHEQUE'
        | 'MPESA'
        | 'CARD'
        | 'OTHER'
        | 'DIRECT_REMIT';
      depositIntoAc?: string;
      refNo?: string;
      chequeNo?: string;
      chequeDate?: string;
      recordingDate?: string | Date;
      amountReceived: number;
      notes?: string;
      tenantId?: string;
      landlordId?: string;
      recordDate?: string | Date;
      bankingDate?: string | Date;
      paymentRefNo?: string;
      amountVatInclusive?: boolean;
      receiptTo?: 'Landlord' | 'GeneralLedger';
      drtOrDrf?: 'DirectReceipt' | 'DepositRefund';
      memo?: string;
      paymentBank?: string;
      currency?: string;
      spotRate?: number;
      receiptLines?: {
        date: string | Date;
        invNo?: string;
        particular: string;
        invoiceTotal: number;
        prevReceipts?: number;
        amtDue: number;
        payment: number;
        newBalance: number;
        whtTax?: number;
      }[];
      payments?: {
        invoiceId?: string;
        agreementId?: string;
        paymentDate: string | Date;
        amount: number;
        currency?: string;
        spotRate?: number;
        paymentMethod:
          | 'CASH'
          | 'BANK_TRANSFER'
          | 'CHEQUE'
          | 'MPESA'
          | 'CARD'
          | 'OTHER'
          | 'DIRECT_REMIT';
        paymentReference?: string;
        payee?: string;
        paidFrom?: string;
        paidTo?: string;
        paymentType?: 'ApplyToBill' | 'CashPayment';
        chequeNumber?: string;
        chequeDate?: string;
        mpesaReceiptNumber?: string;
        mpesaPhoneNumber?: string;
        notes?: string;
        attachments?: string;
      }[];
      recordedBy?: string;
    },
    tenantId?: string,
  ) {
    await assertOwnReferences(this.prisma, tenantId, {
      invoice: (data.payments ?? []).map((payment) => payment.invoiceId),
      agreement: (data.payments ?? []).map((payment) => payment.agreementId),
    });

    assertPositiveAmount(data.amountReceived, 'Amount received');
    for (const payment of data.payments ?? []) {
      assertPositiveAmount(payment.amount, 'Payment amount');
    }

    const receiptData: Prisma.ReceiptCreateInput = {
      receiptId: data.receiptId || this.generateReceiptNumber(),
      receiptType: (data.receiptType as any) || 'ApplyToInvoice',
      receiptCategory: (data.receiptCategory as any) || 'Rent',
      receivedFrom: data.receivedFrom,
      paymentMethod: data.paymentMethod as any,
      depositIntoAc: data.depositIntoAc,
      refNo: data.refNo,
      chequeNo: data.chequeNo,
      chequeDate: data.chequeDate ? new Date(data.chequeDate) : undefined,
      recordingDate: data.recordingDate
        ? new Date(data.recordingDate)
        : new Date(),
      amountReceived: data.amountReceived,
      notes: data.notes,
      recordDate: data.recordDate ? new Date(data.recordDate) : undefined,
      bankingDate: data.bankingDate ? new Date(data.bankingDate) : undefined,
      paymentRefNo: data.paymentRefNo,
      amountVatInclusive: data.amountVatInclusive ?? true,
      // Money that bypassed the estate was collected for the owner, so the
      // receipt says so — the client does not get to decide this one.
      receiptTo:
        data.paymentMethod === DIRECT_REMIT_METHOD
          ? 'Landlord'
          : (data.receiptTo as any) || 'Landlord',
      // A receipt recorded when money arrived is a direct receipt. The old
      // default was "deposit refund", which described the opposite event and
      // disagreed with every seeded receipt in this product.
      drtOrDrf: (data.drtOrDrf as any) || 'DirectReceipt',
      memo: data.memo,
      paymentBank: data.paymentBank,
      currency: data.currency || 'KES',
      spotRate: data.spotRate || 1,
      recordedBy: data.recordedBy,
    };

    // Verify tenant/landlord relations belong to this tenant before
    // connecting them — otherwise a receipt could be attached to
    // another organization's records.
    if (data.tenantId && tenantId) {
      await assertTenantRecord(this.prisma.tenant, {
        id: data.tenantId,
        organizationId: tenantId,
      });
    }
    if (data.landlordId && tenantId) {
      await assertTenantRecord(this.prisma.landlord, {
        id: data.landlordId,
        organizationId: tenantId,
      });
    }

    // Add tenant organization if provided
    if (tenantId) {
      receiptData.organization = { connect: { id: tenantId } };
    }

    // Add tenant relation if provided
    if (data.tenantId) {
      receiptData.tenant = { connect: { id: data.tenantId } };
    }

    // Add landlord relation if provided
    if (data.landlordId) {
      receiptData.landlord = { connect: { id: data.landlordId } };
    }

    // Add receipt lines if provided
    if (data.receiptLines && data.receiptLines.length > 0) {
      receiptData.receiptLines = {
        create: data.receiptLines.map((line) => ({
          date: new Date(line.date),
          invNo: line.invNo,
          particular: line.particular,
          invoiceTotal: line.invoiceTotal,
          prevReceipts: line.prevReceipts || 0,
          amtDue: line.amtDue,
          payment: line.payment,
          newBalance: line.newBalance,
          whtTax: line.whtTax || 0,
        })),
      };
    }

    // Normalize payments (also used to apply money to invoices below)
    const paymentsCreate =
      data.payments && data.payments.length > 0
        ? data.payments.map((payment) => ({
            paymentDate: new Date(payment.paymentDate),
            amount: payment.amount,
            currency: payment.currency || 'KES',
            spotRate: payment.spotRate || 1,
            paymentMethod: payment.paymentMethod as any,
            paymentReference: payment.paymentReference,
            payee: payment.payee,
            paidFrom: payment.paidFrom,
            paidTo: payment.paidTo,
            paymentType: (payment.paymentType as any) || 'ApplyToBill',
            chequeNumber: payment.chequeNumber,
            chequeDate: payment.chequeDate
              ? new Date(payment.chequeDate)
              : undefined,
            mpesaReceiptNumber: payment.mpesaReceiptNumber,
            mpesaPhoneNumber: payment.mpesaPhoneNumber,
            notes: payment.notes,
            attachments: payment.attachments,
            recordedBy: data.recordedBy,
            // Add tenant organization if provided
            ...(tenantId && { organization: { connect: { id: tenantId } } }),
            // Add invoice relation if provided
            ...(payment.invoiceId && {
              invoice: { connect: { id: payment.invoiceId } },
            }),
            // Add rental agreement relation if provided
            ...(payment.agreementId && {
              agreement: { connect: { id: payment.agreementId } },
            }),
          }))
        : [];

    if (paymentsCreate.length > 0) {
      // The receipt total must equal what was actually applied
      const totalApplied = paymentsCreate.reduce(
        (sum, p) => sum + Number(p.amount),
        0,
      );
      if (Math.abs(totalApplied - Number(data.amountReceived)) > 0.01) {
        throw new BadRequestException(
          `Sum of payments (${totalApplied.toFixed(2)}) must equal amount received (${Number(data.amountReceived).toFixed(2)})`,
        );
      }
    }

    // Receipt creation moves money, so run it (and the invoice balance
    // updates, and the GL postings) in a single transaction: either everything
    // lands or nothing does. Invoice balances are only updated for invoices we
    // own — a receipt can never apply money to another tenant's invoice.
    return this.prisma.$transaction(async (tx) => {
      // Checked before anything is written, so the lines of this receipt may
      // share one code (a single transfer split over several invoices).
      const mpesa = data.paymentMethod === 'MPESA';
      await assertUnusedMpesaCodes(tx, tenantId, [
        ...(mpesa ? [data.refNo, data.paymentRefNo] : []),
        ...(data.payments ?? []).flatMap((payment) => [
          payment.mpesaReceiptNumber,
          payment.paymentMethod === 'MPESA' ? payment.paymentReference : null,
        ]),
      ]);
      await lockRows(
        tx,
        'invoices',
        (data.payments ?? []).map((payment) => payment.invoiceId),
      );

      const receipt = await tx.receipt.create({ data: receiptData });

      // Money applied to a specific invoice relieves AR; any part of the
      // receipt that is not allocated is posted on-account so the cash is
      // still reflected in the ledger.
      const onAccount: { id: string; amount: number }[] = [];

      for (const payment of paymentsCreate) {
        const amount = this.round2(Number(payment.amount));
        const invoiceId = payment.invoice?.connect?.id;

        // Created here rather than nested on the receipt, so the allocation row
        // below can point at the exact payment this money came in on — two
        // lines with the same amount would be indistinguishable otherwise.
        const createdPayment = await tx.payment.create({
          data: {
            ...payment,
            receipt: { connect: { id: receipt.id } },
          },
        });

        if (!invoiceId) {
          onAccount.push({ id: createdPayment.id, amount });
          continue;
        }

        const invoiceWhere: Prisma.InvoiceWhereInput = { id: invoiceId };
        if (tenantId) invoiceWhere.organizationId = tenantId;
        const invoice = await tx.invoice.findFirst({
          where: invoiceWhere,
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            status: true,
            balanceAmount: true,
            paidAmount: true,
            taxWithheldAmount: true,
            taxSummary: true,
            agreement: { select: { tenantId: true } },
          },
        });
        if (!invoice) {
          throw new NotFoundException(
            'Invoice not found for payment allocation',
          );
        }
        if (invoice.status === 'CANCELLED') {
          throw new BadRequestException(
            `Invoice ${invoice.invoiceNumber} is CANCELLED and cannot receive payments`,
          );
        }

        // An invoice absorbs only what it still owes; the rest is the
        // customer's money and is credited, not dropped.
        const allocation = allocateToInvoice(
          {
            totalAmount: Number(invoice.totalAmount),
            balanceAmount: Number(invoice.balanceAmount),
            paidAmount: Number(invoice.paidAmount),
            status: invoice.status,
          },
          amount,
        );

        // Recorded as an allocation so a later refund knows exactly how much of
        // this payment settled the bill.
        if (allocation.applied > 0) {
          await tx.paymentAllocation.create({
            data: {
              paymentId: createdPayment.id,
              invoiceId: invoice.id,
              amount: allocation.applied,
              createdBy: data.recordedBy,
            },
          });
        }

        // One definition of the money columns — see invoice-settlement.ts.
        await syncInvoiceSettlement(tx, invoice.id, tenantId);
        await tx.payment.update({
          where: { id: createdPayment.id },
          data: { appliedAmount: amount },
        });

        if (allocation.surplus > 0 && tenantId) {
          await this.creditsService.captureSurplus(
            {
              amount: allocation.surplus,
              reason: `Overpayment on invoice ${invoice.invoiceNumber}`,
              source: CustomerCreditSource.OVERPAYMENT,
              sourcePaymentId: createdPayment.id,
              tenantId: invoice.agreement?.tenantId ?? undefined,
              landlordId: data.landlordId,
              currency: receipt.currency,
              createdBy: data.recordedBy,
            },
            tenantId,
            tx,
          );
        }

        if (tenantId) {
          await this.accountingService.postPaymentReceived(
            {
              amount,
              paymentDate: payment.paymentDate,
              paymentMethod: payment.paymentMethod as string,
              reference: payment.paymentReference,
              description: `Receipt ${receipt.receiptId} — payment applied`,
              taxWithheld: withheldOn(invoice),
              source: JournalEntrySource.RECEIPT,
              sourceRef: {
                type: 'RECEIPT',
                id: receipt.id,
                paymentId: createdPayment.id,
                number: receipt.receiptId,
              },
            },
            tenantId,
            tx,
          );
        }
      }

      // One entry per payment, so each can be reversed by itself. A receipt
      // with no payment rows is posted whole.
      const entries = paymentsCreate.length
        ? onAccount
        : [{ id: undefined, amount: 0 }];
      for (const entry of tenantId ? entries : []) {
        if (entry.amount <= 0) continue;
        await this.accountingService.postPaymentReceived(
          {
            amount: entry.amount,
            paymentDate: receipt.recordingDate,
            paymentMethod: receipt.paymentMethod as string,
            reference: receipt.refNo ?? undefined,
            description: `Receipt ${receipt.receiptId} — on account`,
            // Money collected for an owner is not income until the owner
            // statement is paid out, so it sits in a liability account.
            onBehalfOfLandlord: Boolean(data.landlordId),
            source: JournalEntrySource.RECEIPT,
            sourceRef: {
              type: 'RECEIPT',
              id: receipt.id,
              ...(entry.id ? { paymentId: entry.id } : {}),
              number: receipt.receiptId,
            },
          },
          tenantId!,
          tx,
        );
      }

      return receipt;
    });
  }

  findAll(tenantId?: string, category?: string) {
    const where: Prisma.ReceiptWhereInput = tenantId
      ? { organizationId: tenantId }
      : {};
    if (category && ['Rent', 'General', 'Refund'].includes(category)) {
      where.receiptCategory = category as any;
    }
    return this.prisma.receipt.findMany({
      where,
      include: {
        tenant: true,
        payments: {
          include: {
            invoice: true,
            agreement: true,
          },
        },
        receiptLines: true,
      },
    });
  }

  async findOne(id: string, tenantId?: string) {
    const where = tenantId ? { id, organizationId: tenantId } : { id };
    return requireRecord(
      this.prisma.receipt.findFirst({
        where,
        include: {
          tenant: true,
          payments: {
            include: {
              invoice: true,
              agreement: true,
            },
          },
          receiptLines: true,
        },
      }),
      'Receipt',
    );
  }

  /** Removes the receipt and undoes every payment recorded on it. */
  async delete(id: string, tenantId?: string) {
    return this.prisma.$transaction((tx) => this.deleteWithin(tx, id, tenantId));
  }

  /** All or nothing: one receipt that cannot be undone stops the whole batch. */
  async deleteMany(ids: string[], tenantId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.receipt.findMany({
        where: {
          id: { in: ids },
          ...(tenantId && { organizationId: tenantId }),
        },
        select: { id: true },
      });
      for (const row of rows) await this.deleteWithin(tx, row.id, tenantId);
      return { deleted: rows.length };
    });
  }

  private async deleteWithin(
    tx: Prisma.TransactionClient,
    id: string,
    tenantId?: string,
  ) {
    const receipt = await requireRecord(
      tx.receipt.findFirst({
        where: { id, ...(tenantId && { organizationId: tenantId }) },
        include: { payments: { select: { id: true, isReversed: true } } },
      }),
      'Receipt',
    );
    if (receipt.receiptCategory === 'Refund') {
      throw new BadRequestException(
        'A refund receipt records money paid out and cannot be deleted',
      );
    }
    for (const payment of receipt.payments) {
      if (!payment.isReversed) {
        await reversePaymentWithin(
          tx,
          this.accountingService,
          payment.id,
          tenantId,
          undefined,
          true,
        );
      }
      await tx.payment.delete({ where: { id: payment.id } });
    }
    // Whatever was posted against the receipt itself.
    if (tenantId) {
      await this.accountingService.reverseEntriesForSource(
        id,
        tenantId,
        undefined,
        tx,
      );
    }
    return tx.receipt.delete({ where: { id } });
  }
}

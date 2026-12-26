import { BadRequestException } from '@nestjs/common';
import { CreditStatus, Prisma } from '@prisma/client';
import type { AccountingService } from './accounting/accounting.service';
import { syncInvoiceSettlement } from './invoice-settlement';
import { lockRows } from './money-guards';

type Tx = Prisma.TransactionClient;

/**
 * Undo everything a payment did: the invoices it settled, the credit an
 * overpayment created and its ledger entries. The caller owns the transaction.
 */
export async function reversePaymentWithin(
  tx: Tx,
  accounting: AccountingService,
  paymentId: string,
  organizationId?: string,
  reversedBy?: string,
  /** The receipt and all its payments are being removed together. */
  wholeReceipt = false,
): Promise<void> {
  await lockRows(tx, 'payments', [paymentId]);
  const payment = await tx.payment.findFirstOrThrow({
    where: { id: paymentId, ...(organizationId && { organizationId }) },
    include: {
      allocations: { select: { invoiceId: true } },
      sourceCredits: true,
      refunds: { select: { id: true } },
    },
  });
  if (payment.isReversed) {
    throw new BadRequestException('Payment is already reversed');
  }
  if (payment.refunds.length > 0) {
    throw new BadRequestException(
      'Money has been refunded from this payment, so it cannot be reversed',
    );
  }
  if (payment.sourceCredits.some((c) => Number(c.appliedAmount) > 0)) {
    throw new BadRequestException(
      'The overpayment credit from this payment has already been used on an invoice',
    );
  }

  // Receipts saved before entries named their payment can only be reversed
  // whole, unless the receipt holds just this one.
  let receiptEntries: string | null = null;
  if (payment.receiptId && !wholeReceipt) {
    const entries = await tx.journalEntry.findMany({
      where: {
        status: 'POSTED',
        sourceRef: { path: ['id'], equals: payment.receiptId },
      },
      select: { sourceRef: true },
    });
    const unnamed = entries.some(
      (e) => !(e.sourceRef as { paymentId?: string } | null)?.paymentId,
    );
    if (unnamed) {
      const siblings = await tx.payment.count({
        where: { receiptId: payment.receiptId },
      });
      if (siblings > 1) {
        throw new BadRequestException(
          'This payment is on an older receipt that can only be undone as a whole. Delete the receipt and record it again.',
        );
      }
      receiptEntries = payment.receiptId;
    }
  }

  const invoiceIds = [
    payment.invoiceId,
    ...payment.allocations.map((a) => a.invoiceId),
  ];
  await lockRows(tx, 'invoices', invoiceIds);

  // Marked first: settlement only counts payments that are not reversed.
  await tx.payment.update({
    where: { id: paymentId },
    data: {
      isReversed: true,
      reversedAt: new Date(),
      reversedBy,
      appliedAmount: 0,
    },
  });
  await tx.customerCredit.updateMany({
    where: { sourcePaymentId: paymentId },
    data: { status: CreditStatus.VOID },
  });
  for (const invoiceId of new Set(invoiceIds)) {
    if (invoiceId) await syncInvoiceSettlement(tx, invoiceId, organizationId);
  }

  for (const sourceId of [paymentId, receiptEntries]) {
    if (!sourceId) continue;
    await accounting.reverseEntriesForSource(
      sourceId,
      organizationId,
      reversedBy,
      tx,
    );
  }
}

import type { AccountingService } from './accounting/accounting.service';
import { reversePaymentWithin } from './payment-reversal';

/** The rules that keep a reversal from leaving money counted twice or not at all. */
describe('reversePaymentWithin', () => {
  const base = {
    id: 'pay-1',
    isReversed: false,
    invoiceId: null as string | null,
    receiptId: null as string | null,
    allocations: [] as { invoiceId: string }[],
    sourceCredits: [] as { appliedAmount: number }[],
    refunds: [] as { id: string }[],
  };

  const accounting = { reverseEntriesForSource: jest.fn() };

  function mockTx(payment: object, entries: object[] = [], siblings = 1) {
    return {
      $queryRaw: jest.fn(),
      payment: {
        findFirstOrThrow: jest.fn().mockResolvedValue(payment),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(siblings),
      },
      customerCredit: { updateMany: jest.fn() },
      journalEntry: { findMany: jest.fn().mockResolvedValue(entries) },
    };
  }

  const reverse = (tx: ReturnType<typeof mockTx>, wholeReceipt = false) =>
    reversePaymentWithin(
      tx as never,
      accounting as unknown as AccountingService,
      'pay-1',
      'org-1',
      'user-1',
      wholeReceipt,
    );

  beforeEach(() => accounting.reverseEntriesForSource.mockClear());

  it.each([
    ['already reversed', { isReversed: true }, /already reversed/],
    ['refunded', { refunds: [{ id: 'r' }] }, /refunded/],
    ['credit spent', { sourceCredits: [{ appliedAmount: 5 }] }, /credit/],
  ])('refuses a payment that is %s', async (_name, change, message) => {
    const tx = mockTx({ ...base, ...change });
    await expect(reverse(tx)).rejects.toThrow(message);
    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it('marks the payment reversed, voids its credit and reverses the ledger', async () => {
    const tx = mockTx(base);
    await reverse(tx);
    expect(tx.payment.update.mock.calls[0][0].data.isReversed).toBe(true);
    expect(tx.customerCredit.updateMany).toHaveBeenCalledWith({
      where: { sourcePaymentId: 'pay-1' },
      data: { status: 'VOID' },
    });
    expect(accounting.reverseEntriesForSource).toHaveBeenCalledTimes(1);
  });

  const oldEntry = [{ sourceRef: { type: 'RECEIPT', id: 'rcpt-1' } }];
  const onReceipt = { ...base, receiptId: 'rcpt-1' };

  it('will not reverse one of several payments on an older receipt', async () => {
    await expect(reverse(mockTx(onReceipt, oldEntry, 2))).rejects.toThrow(
      /as a whole/,
    );
  });

  it('reverses the receipt entry when the older receipt has one payment', async () => {
    await reverse(mockTx(onReceipt, oldEntry, 1));
    expect(
      accounting.reverseEntriesForSource.mock.calls.map((c) => c[0]),
    ).toEqual(['pay-1', 'rcpt-1']);
  });

  it('allows it when the whole receipt is being removed', async () => {
    await reverse(mockTx(onReceipt, oldEntry, 2), true);
    expect(accounting.reverseEntriesForSource).toHaveBeenCalledTimes(1);
  });
});

import { ArgumentMetadata, ValidationPipe } from '@nestjs/common';
import { CreateInvoiceDto, UpdateInvoiceDto } from './invoice.dto';

// The same options as main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const body = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
  type: 'body',
  metatype,
});

describe('invoice DTOs: payment state cannot be set by hand', () => {
  it.each(['PAID', 'PARTIALLY_PAID', 'PENDING', 'OVERDUE'])(
    'refuses status %s',
    async (status) => {
      await expect(
        pipe.transform({ status }, body(UpdateInvoiceDto)),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('allows cancelling', async () => {
    await expect(
      pipe.transform({ status: 'CANCELLED' }, body(UpdateInvoiceDto)),
    ).resolves.toEqual({ status: 'CANCELLED' });
  });

  it('strips the money columns from an edit', async () => {
    const result: unknown = await pipe.transform(
      { memo: 'x', paidAmount: 500, balanceAmount: 0, totalAmount: 1 },
      body(UpdateInvoiceDto),
    );
    expect(result).toEqual({ memo: 'x' });
  });

  it('strips payment state from a new invoice', async () => {
    const result: unknown = await pipe.transform(
      {
        transactionClass: 'RENT',
        issueDate: '2026-12-01',
        dueDate: '2026-12-31',
        amount: 100,
        totalAmount: 100,
        paidAmount: 100,
        balanceAmount: 0,
        status: 'PAID',
        billingPeriod: '2026-12',
      },
      body(CreateInvoiceDto),
    );
    for (const key of [
      'paidAmount',
      'balanceAmount',
      'status',
      'billingPeriod',
    ]) {
      expect(result).not.toHaveProperty(key);
    }
  });
});

import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * Row locks held until the surrounding transaction ends. Two writers that both
 * read a balance before either writes it would each believe the full amount was
 * still owed; with the row locked the second one waits and reads the new figure.
 */
export async function lockRows(
  tx: Tx,
  table: 'invoices' | 'payments' | 'customer_credits',
  ids: (string | null | undefined)[],
): Promise<void> {
  const wanted = [...new Set(ids.filter(Boolean))] as string[];
  if (wanted.length === 0) return;
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id IN (${Prisma.join(wanted)}) ORDER BY id FOR UPDATE`,
  );
}

export function assertPositiveAmount(value: unknown, label = 'Amount'): void {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new BadRequestException(`${label} must be greater than zero`);
  }
}

/** For figures where zero is legitimate. Absent values are not checked. */
export function assertNotNegative(values: Record<string, unknown>): void {
  for (const [label, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException(`${label} cannot be negative`);
    }
  }
}

/**
 * One M-Pesa transaction can be recorded only once per organization. Splitting
 * it over several invoices is done within one receipt, or by allocating the
 * payment. Reversing the earlier record frees the code again.
 */
export async function assertUnusedMpesaCodes(
  tx: Tx,
  organizationId: string | undefined,
  codes: (string | null | undefined)[],
): Promise<void> {
  if (!organizationId) return;
  const wanted = [
    ...new Set(codes.map((code) => code?.trim().toUpperCase()).filter(Boolean)),
  ].sort() as string[];

  for (const code of wanted) {
    // Serialises concurrent submissions of the same code.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${organizationId}:${code}`}))`;

    const same = { equals: code, mode: 'insensitive' as const };
    const payment = await tx.payment.findFirst({
      where: {
        organizationId,
        isReversed: false,
        OR: [
          { mpesaReceiptNumber: same },
          { paymentMethod: 'MPESA', paymentReference: same },
        ],
      },
      select: { id: true },
    });
    const receipt = payment
      ? null
      : await tx.receipt.findFirst({
          where: {
            organizationId,
            paymentMethod: 'MPESA',
            OR: [{ refNo: same }, { paymentRefNo: same }],
            AND: {
              OR: [
                { payments: { none: {} } },
                { payments: { some: { isReversed: false } } },
              ],
            },
          },
          select: { id: true },
        });
    if (payment || receipt) {
      throw new ConflictException(
        `M-Pesa code ${code} has already been recorded`,
      );
    }
  }
}

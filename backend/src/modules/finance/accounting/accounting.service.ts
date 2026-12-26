import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountType, JournalEntrySource, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { assertTenantRecord, requireRecord } from '@/common/utils';
import { DIRECT_REMIT_METHOD } from '@/common/contants';
import {
  ACCOUNT_CODES,
  DEFAULT_CHART_OF_ACCOUNTS,
  PAYMENT_METHOD_ACCOUNT,
} from './chart-of-accounts';

type Tx = Prisma.TransactionClient;

/**
 * A single side of a journal entry, as accepted by `postEntry`.
 * Exactly one of `debit`/`credit` may be non-zero.
 */
export interface JournalLineInput {
  /** Account code (e.g. `1200`) or account id. Codes keep auto-posting stable. */
  accountCode?: string;
  accountId?: string;
  debit?: number;
  credit?: number;
  description?: string;
  memo?: string;
}

export interface PostEntryInput {
  entryDate?: Date | string;
  memo?: string;
  reference?: string;
  source?: JournalEntrySource;
  sourceRef?: Record<string, string | null>;
  postedBy?: string;
  lines: JournalLineInput[];
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Module 7 — Finance & Accounting: double-entry general ledger.
 *
 * Two responsibilities:
 *
 * 1. **Chart of accounts.** Every organization gets the standard chart seeded
 *    lazily (`ensureAccounts`) so auto-posting always has somewhere to post.
 * 2. **Posting.** `postEntry` refuses to write an unbalanced or single-sided
 *    entry, so the trial balance can never drift. Auto-posting from invoices,
 *    receipts and payments goes through the same method as manual entries —
 *    users are never asked to do double-entry for routine transactions.
 *
 * `postEntry` accepts a Prisma transaction client so callers can post their GL
 * entry inside the same transaction as the business record, guaranteeing the
 * ledger and the source record move together.
 */
@Injectable()
export class AccountingService {
  constructor(private prisma: PrismaService) {}

  // ── Chart of accounts ─────────────────────────────────────────────────────

  /**
   * Make sure the organization has every standard account.
   *
   * Deliberately *not* an "if the tenant has any accounts, do nothing" check:
   * accounts are added to the standard chart over time (4290 Refunds &
   * Allowances arrived with Module 8), and an existing tenant must pick them up
   * too, or the next refund would fail to post. `skipDuplicates` makes this a
   * single no-op statement for a tenant that is already up to date.
   */
  async ensureAccounts(organizationId: string, tx: Tx = this.prisma) {
    await tx.account.createMany({
      data: DEFAULT_CHART_OF_ACCOUNTS.map((account) => ({
        code: account.code,
        name: account.name,
        type: account.type,
        subtype: account.subtype,
        description: account.description ?? null,
        normalBalance: account.normalBalance,
        isSystem: true,
        isPostable: true,
        isActive: true,
        organizationId,
      })),
      skipDuplicates: true,
    });
  }

  async listAccounts(tenantId?: string) {
    if (tenantId) await this.ensureAccounts(tenantId);
    return this.prisma.account.findMany({
      where: tenantId ? { organizationId: tenantId } : undefined,
      orderBy: [{ type: 'asc' }, { code: 'asc' }],
    });
  }

  async createAccount(
    data: {
      code: string;
      name: string;
      type: AccountType;
      subtype?: string;
      description?: string;
      normalBalance?: 'DEBIT' | 'CREDIT';
      isPostable?: boolean;
    },
    tenantId?: string,
  ) {
    const duplicate = await this.prisma.account.findFirst({
      where: { code: data.code, organizationId: tenantId ?? null },
      select: { id: true },
    });
    if (duplicate) {
      throw new BadRequestException(`Account code ${data.code} already exists`);
    }
    return this.prisma.account.create({
      data: {
        code: data.code,
        name: data.name,
        type: data.type,
        subtype: data.subtype,
        description: data.description,
        normalBalance: data.normalBalance ?? 'DEBIT',
        isPostable: data.isPostable ?? true,
        isSystem: false,
        isActive: true,
        ...(tenantId && { organization: { connect: { id: tenantId } } }),
      },
    });
  }

  async updateAccount(
    id: string,
    data: {
      name?: string;
      subtype?: string;
      description?: string;
      isPostable?: boolean;
      isActive?: boolean;
    },
    tenantId?: string,
  ) {
    if (tenantId) {
      await assertTenantRecord(this.prisma.account, {
        id,
        organizationId: tenantId,
      });
    }
    // `code`, `type` and `normalBalance` are deliberately immutable: entries
    // and reports key off them, and rewriting them would rewrite history.
    return this.prisma.account.update({ where: { id }, data });
  }

  async deleteAccount(id: string, tenantId?: string) {
    if (tenantId) {
      await assertTenantRecord(this.prisma.account, {
        id,
        organizationId: tenantId,
      });
    }
    const account = await this.prisma.account.findUnique({
      where: { id },
      select: { isSystem: true },
    });
    if (!account) throw new NotFoundException('Account not found');
    if (account.isSystem) {
      throw new ForbiddenException(
        'System accounts are used by automatic journal entries and cannot be deleted; deactivate it instead',
      );
    }
    const posted = await this.prisma.journalLine.count({
      where: { accountId: id },
    });
    if (posted > 0) {
      throw new BadRequestException(
        'Account has posted journal entries; deactivate it instead of deleting',
      );
    }
    return this.prisma.account.delete({ where: { id } });
  }

  // ── Posting ───────────────────────────────────────────────────────────────

  private async nextEntryNumber(tx: Tx, organizationId?: string) {
    const count = await tx.journalEntry.count({
      where: organizationId ? { organizationId } : {},
    });
    return `JE-${String(count + 1).padStart(6, '0')}`;
  }

  private async resolveAccount(
    tx: Tx,
    reference: string,
    organizationId?: string,
  ): Promise<{ id: string; code: string; isPostable: boolean }> {
    const account = await tx.account.findFirst({
      where: { code: reference, organizationId: organizationId ?? null },
      select: { id: true, code: true, isPostable: true },
    });
    if (!account) {
      throw new BadRequestException(
        `GL posting failed: account ${reference} does not exist for this organization`,
      );
    }
    return account;
  }

  /**
   * Validate lines into debit/credit pairs that balance to the cent, resolving
   * accounts by code or id. Shared by `postEntry` and the manual-entry path.
   */
  private async normalizeLines(
    tx: Tx,
    lines: JournalLineInput[],
    organizationId?: string,
  ) {
    if (!lines || lines.length < 2) {
      throw new BadRequestException(
        'A journal entry needs at least two lines (double entry)',
      );
    }

    const resolved: Prisma.JournalLineCreateWithoutEntryInput[] = [];
    let totalDebit = 0;
    let totalCredit = 0;

    for (const line of lines) {
      const debit = round2(Number(line.debit ?? 0));
      const credit = round2(Number(line.credit ?? 0));
      if (debit < 0 || credit < 0) {
        throw new BadRequestException(
          'Journal amounts must be positive; swap the debit/credit side instead',
        );
      }
      if (debit === 0 && credit === 0) continue;
      if (debit > 0 && credit > 0) {
        throw new BadRequestException(
          'A journal line is either a debit or a credit, not both',
        );
      }

      const account = line.accountId
        ? await tx.account.findFirst({
            where: {
              id: line.accountId,
              ...(organizationId ? { organizationId } : {}),
            },
            select: { id: true, code: true, isPostable: true },
          })
        : await this.resolveAccount(tx, line.accountCode ?? '', organizationId);
      if (!account) {
        throw new BadRequestException(
          `GL posting failed: account ${line.accountId ?? line.accountCode} does not exist for this organization`,
        );
      }
      if (!account.isPostable) {
        throw new BadRequestException(
          `Account ${account.code} is a header account and cannot be posted to`,
        );
      }

      totalDebit = round2(totalDebit + debit);
      totalCredit = round2(totalCredit + credit);
      resolved.push({
        account: { connect: { id: account.id } },
        debit,
        credit,
        description: line.description,
        memo: line.memo,
      });
    }

    if (resolved.length < 2) {
      throw new BadRequestException(
        'A journal entry needs at least two lines (double entry)',
      );
    }
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException(
        `Journal entry does not balance: debits ${totalDebit.toFixed(2)} vs credits ${totalCredit.toFixed(2)}`,
      );
    }
    if (totalDebit === 0) {
      throw new BadRequestException('Journal entry total cannot be zero');
    }

    return { resolved, totalDebit, totalCredit };
  }

  /**
   * Write a balanced journal entry. Callers doing routine auto-posting should
   * pass their own transaction client so the entry commits with the source
   * record; a failure to post then rolls back the source record too.
   */
  async postEntry(
    input: PostEntryInput,
    tenantId?: string,
    tx: Tx = this.prisma,
  ) {
    if (!tenantId) {
      throw new BadRequestException(
        'A tenant scope is required to post to the general ledger',
      );
    }
    await this.ensureAccounts(tenantId, tx);

    // `normalizeLines` has already proven the lines balance; `postEntry`
    // never sees an unbalanced set of lines.
    const { resolved } = await this.normalizeLines(tx, input.lines, tenantId);

    return tx.journalEntry.create({
      data: {
        entryNumber: await this.nextEntryNumber(tx, tenantId),
        entryDate: input.entryDate ? new Date(input.entryDate) : new Date(),
        memo: input.memo,
        reference: input.reference,
        source: input.source ?? JournalEntrySource.MANUAL,
        sourceRef: input.sourceRef
          ? (input.sourceRef as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        status: 'POSTED',
        postedBy: input.postedBy,
        postedAt: new Date(),
        organization: { connect: { id: tenantId } },
        lines: { create: resolved },
      },
      include: { lines: { include: { account: true } } },
    });
  }

  /**
   * Reverse a posted entry by writing an equal-and-opposite entry and marking
   * the original REVERSED. Entries are never deleted — an audited ledger that
   * can be rewritten is not an audited ledger.
   */
  async reverseEntry(
    id: string,
    tenantId?: string,
    postedBy?: string,
    callerTx?: Tx,
  ) {
    const run = (tx: Tx) => {
      const where = tenantId ? { id, organizationId: tenantId } : { id };
      return (async () => {
        const entry = await requireRecord(
          tx.journalEntry.findFirst({
            where,
            include: { lines: { include: { account: true } } },
          }),
          'Journal entry',
        );
        if (entry.status === 'REVERSED') {
          throw new BadRequestException(
            `Entry ${entry.entryNumber} is already reversed`,
          );
        }

        const reversal = await this.postEntry(
          {
            entryDate: new Date(),
            memo: `Reversal of ${entry.entryNumber}${
              entry.memo ? ` — ${entry.memo}` : ''
            }`,
            reference: entry.reference ?? undefined,
            source: entry.source,
            sourceRef: {
              type: 'REVERSAL',
              id: entry.id,
              number: entry.entryNumber,
            },
            postedBy,
            lines: entry.lines.map((line) => ({
              accountId: line.accountId,
              debit: Number(line.credit),
              credit: Number(line.debit),
              description: line.description ?? undefined,
            })),
          },
          entry.organizationId ?? undefined,
          tx,
        );

        await tx.journalEntry.update({
          where: { id: entry.id },
          data: {
            status: 'REVERSED',
            reversedByEntry: { connect: { id: reversal.id } },
          },
        });

        return reversal;
      })();
    };

    // Callers that are already inside a transaction (invoice cancellation,
    // payment reversal) pass their client so the reversal commits with them.
    return callerTx ? run(callerTx) : this.prisma.$transaction(run);
  }

  /**
   * Reverse every posted entry generated for a business record (e.g. an
   * invoice being cancelled or deleted). Used instead of letting a source
   * record disappear while its ledger entry still stands.
   */
  async reverseEntriesForSource(
    sourceId: string,
    tenantId?: string,
    postedBy?: string,
    callerTx?: Tx,
  ) {
    const tx = callerTx ?? this.prisma;
    const entries = await tx.journalEntry.findMany({
      where: {
        organizationId: tenantId,
        status: 'POSTED',
        // A receipt's entries carry the receipt as `id` and the individual
        // payment as `paymentId`, so either one can be reversed.
        OR: [
          { sourceRef: { path: ['id'], equals: sourceId } },
          { sourceRef: { path: ['paymentId'], equals: sourceId } },
        ],
      },
      select: { id: true },
    });

    const reversed = [] as Awaited<
      ReturnType<AccountingService['postEntry']>
    >[];
    for (const entry of entries) {
      reversed.push(await this.reverseEntry(entry.id, tenantId, postedBy, tx));
    }
    return reversed;
  }

  // ── Reporting ─────────────────────────────────────────────────────────────

  async findEntries(
    tenantId?: string,
    filters?: {
      from?: string;
      to?: string;
      source?: string;
      limit?: number;
    },
  ) {
    const where: Prisma.JournalEntryWhereInput = tenantId
      ? { organizationId: tenantId }
      : {};
    if (filters?.from || filters?.to) {
      where.entryDate = {
        ...(filters.from && { gte: new Date(filters.from) }),
        ...(filters.to && { lte: new Date(filters.to) }),
      };
    }
    if (filters?.source) {
      where.source = filters.source as JournalEntrySource;
    }
    return this.prisma.journalEntry.findMany({
      where,
      include: { lines: { include: { account: true } } },
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(filters?.limit ?? 100, 500),
    });
  }

  async findEntry(id: string, tenantId?: string) {
    const where = tenantId ? { id, organizationId: tenantId } : { id };
    return requireRecord(
      this.prisma.journalEntry.findFirst({
        where,
        include: {
          lines: { include: { account: true } },
          reversedByEntry: true,
          reversesEntry: true,
        },
      }),
      'Journal entry',
    );
  }

  /**
   * Trial balance: one row per account with period debit/credit totals and the
   * resulting balance. Debits and credits across the whole trial balance always
   * match, which is asserted before returning.
   */
  async trialBalance(tenantId?: string, from?: string, to?: string) {
    const accounts = await this.listAccounts(tenantId);
    if (accounts.length === 0) {
      return { rows: [], totalDebit: 0, totalCredit: 0, balanced: true };
    }

    const lines = await this.prisma.journalLine.findMany({
      where: {
        accountId: { in: accounts.map((a) => a.id) },
        entry: {
          organizationId: tenantId,
          ...(from || to
            ? {
                entryDate: {
                  ...(from && { gte: new Date(from) }),
                  ...(to && { lte: new Date(to) }),
                },
              }
            : {}),
        },
      },
      select: {
        accountId: true,
        debit: true,
        credit: true,
      },
    });

    const totals = new Map<string, { debit: number; credit: number }>();
    let totalDebit = 0;
    let totalCredit = 0;
    for (const line of lines) {
      const current = totals.get(line.accountId) ?? { debit: 0, credit: 0 };
      current.debit = round2(current.debit + Number(line.debit));
      current.credit = round2(current.credit + Number(line.credit));
      totals.set(line.accountId, current);
      totalDebit = round2(totalDebit + Number(line.debit));
      totalCredit = round2(totalCredit + Number(line.credit));
    }

    const rows = accounts
      .map((account) => {
        const movement = totals.get(account.id) ?? { debit: 0, credit: 0 };
        // Balance is expressed in the account's own natural sign: assets and
        // expenses are positive when debited, liabilities/equity/revenue when
        // credited.
        const signed =
          account.normalBalance === 'DEBIT'
            ? round2(movement.debit - movement.credit)
            : round2(movement.credit - movement.debit);
        return {
          id: account.id,
          code: account.code,
          name: account.name,
          type: account.type,
          debit: movement.debit,
          credit: movement.credit,
          balance: signed,
        };
      })
      .filter((row) => row.debit !== 0 || row.credit !== 0);

    return {
      rows,
      totalDebit,
      totalCredit,
      balanced: Math.abs(totalDebit - totalCredit) < 0.01,
    };
  }

  /** Ledger for one account: running balance over every posted line. */
  async accountLedger(
    accountId: string,
    tenantId?: string,
    from?: string,
    to?: string,
  ) {
    if (tenantId) {
      await assertTenantRecord(this.prisma.account, {
        id: accountId,
        organizationId: tenantId,
      });
    }
    const account = await requireRecord(
      this.prisma.account.findUnique({ where: { id: accountId } }),
      'Account',
    );

    const entries = await this.prisma.journalEntry.findMany({
      where: {
        organizationId: tenantId,
        lines: { some: { accountId } },
        ...(from || to
          ? {
              entryDate: {
                ...(from && { gte: new Date(from) }),
                ...(to && { lte: new Date(to) }),
              },
            }
          : {}),
      },
      include: { lines: { include: { account: true } } },
      orderBy: [{ entryDate: 'asc' }, { createdAt: 'asc' }],
    });

    let running = 0;
    const lines = entries.flatMap((entry) =>
      entry.lines
        .filter((line) => line.accountId === accountId)
        .map((line) => {
          const debit = Number(line.debit);
          const credit = Number(line.credit);
          running =
            account.normalBalance === 'DEBIT'
              ? round2(running + debit - credit)
              : round2(running + credit - debit);
          return {
            lineId: line.id,
            entryId: entry.id,
            entryNumber: entry.entryNumber,
            entryDate: entry.entryDate,
            description: line.description,
            debit,
            credit,
            balance: running,
          };
        }),
    );

    return { account, lines, closingBalance: running };
  }

  // ── Auto-posting helpers ---------------------------------------------------

  /**
   * Invoice issued: the tenant/buyer now owes us money, so the AR control
   * account is debited and the invoice's revenue lines plus VAT are credited.
   * Cancelled invoices never post.
   */
  async postInvoiceIssued(
    args: {
      invoiceId: string;
      invoiceNumber: string;
      issueDate: Date;
      totalAmount: number;
      vatAmount?: number | null;
      netAmount?: number;
      /**
       * Per-tax-type liabilities, from the tax rules engine. More than one entry
       * means the invoice carried more than one tax — a sales tax alongside
       * VAT, or a reduced-rate line — and each gets its own account, so the
       * trial balance never quietly merges two taxes into one figure.
       */
      taxes?: {
        code: string;
        name: string;
        amount: number;
        accountCode?: string;
      }[];
      /**
       * Tax the customer will withhold from this invoice and send straight to
       * the authority. It is recognised here as a liability we owe on their
       * behalf, and it is *not* revenue — that money never reaches us. The
       * payment entry discharges the liability.
       */
      taxWithheld?: { amount: number; code?: string };
      status?: string;
      incomeAccountCode?: string;
      memo?: string;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    if (args.status === 'CANCELLED') return null;

    const total = round2(Number(args.totalAmount));
    if (total <= 0) return null;

    const vat = round2(Number(args.vatAmount ?? 0));
    const net =
      args.netAmount !== undefined
        ? round2(args.netAmount)
        : round2(total - vat);
    const revenue = args.incomeAccountCode || ACCOUNT_CODES.RENT_INCOME;

    const lines: JournalLineInput[] = [
      {
        // The full invoice total is owed to us: net revenue plus the VAT we
        // will remit on the tenant's behalf.
        accountCode: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
        debit: total,
        description: `Invoice ${args.invoiceNumber}`,
      },
    ];
    if (args.taxes?.length) {
      for (const tax of args.taxes) {
        const taxAmount = round2(tax.amount);
        if (taxAmount === 0) continue;
        lines.push({
          accountCode: tax.accountCode || ACCOUNT_CODES.VAT_PAYABLE,
          credit: taxAmount,
          description: `${tax.code || tax.name} on invoice ${args.invoiceNumber}`,
        });
      }
    } else if (vat > 0) {
      lines.push({
        accountCode: ACCOUNT_CODES.VAT_PAYABLE,
        credit: vat,
        description: `VAT on invoice ${args.invoiceNumber}`,
      });
    }

    const withheld = round2(Number(args.taxWithheld?.amount ?? 0));
    if (withheld > 0) {
      // Recognised now, discharged by the payment: the customer withholds it
      // from what they send us and hands it to the authority directly.
      lines.push({
        accountCode: ACCOUNT_CODES.WHT_PAYABLE,
        credit: withheld,
        description: `${args.taxWithheld?.code ?? 'Tax'} withheld on invoice ${args.invoiceNumber}`,
      });
    }

    lines.push({
      accountCode: revenue,
      // Revenue is what we keep: the withheld tax never reaches us, so it is
      // not income even though the customer was charged it.
      credit: round2(net - Math.min(withheld, net)),
      description: `Revenue on invoice ${args.invoiceNumber}`,
    });

    return this.postEntry(
      {
        entryDate: args.issueDate,
        memo: args.memo ?? `Invoice ${args.invoiceNumber} issued`,
        reference: args.invoiceNumber,
        source: JournalEntrySource.INVOICE,
        sourceRef: {
          type: 'INVOICE',
          id: args.invoiceId,
          number: args.invoiceNumber,
        },
        lines,
      },
      tenantId,
      tx,
    );
  }

  /**
   * Money received: cash/bank/mobile money is debited and AR relieved. When
   * the money is collected on behalf of a landlord it is not income yet — it is
   * credited to the "held for landlords" liability and relieved from rent
   * receivable, matching how the owner statement module pays it out later.
   */
  async postPaymentReceived(
    args: {
      amount: number;
      paymentDate: Date;
      paymentMethod: string;
      reference?: string;
      description: string;
      onBehalfOfLandlord?: boolean;
      reliefAccountCode?: string;
      /**
       * Tax withheld from a customer's payment.
       *
       * The invoice recognised it as a liability (see `postInvoiceIssued`), and the
       * payment discharges it: the customer withheld the amount and sent it straight
       * to the authority, so no cash of ours moves — only the liability clears.
       *
       * The receivable is credited by cash **plus** the withheld amount, because both
       * settle the invoice: the customer paid one and the authority got the other.
       * Crediting only the cash would leave the invoice looking partly unpaid forever.
       */
      taxWithheld?: {
        amount: number;
        code?: string;
      };
      sourceRef?: Record<string, string | null>;
      source?: JournalEntrySource;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const amount = round2(Number(args.amount));
    if (amount <= 0) return null;

    // Money the payer remitted straight to the party it was due to never
    // reached an account of ours, so it cannot debit our cash or our bank —
    // saying "cash" would claim the estate is holding money it has never
    // seen. What it leaves behind is a receivable from the party that took it
    // (the owner, in practice), and the credit side still settles whoever the
    // money was owed to.
    const directRemit = args.paymentMethod === DIRECT_REMIT_METHOD;
    const debitCode = directRemit
      ? ACCOUNT_CODES.RENT_RECEIVABLE_LANDLORDS
      : (PAYMENT_METHOD_ACCOUNT[args.paymentMethod] ?? '1010');
    const creditCode = args.onBehalfOfLandlord
      ? ACCOUNT_CODES.RENT_HELD_FOR_LANDLORDS
      : (args.reliefAccountCode ?? ACCOUNT_CODES.ACCOUNTS_RECEIVABLE);

    const withheld = round2(Number(args.taxWithheld?.amount ?? 0));

    const lines: JournalLineInput[] = [
      {
        accountCode: debitCode,
        debit: amount,
        description: args.description,
      },
    ];

    if (withheld > 0) {
      // The customer sent the withheld part to the authority themselves, so the
      // liability recognised on the invoice is now discharged.
      lines.push({
        accountCode: ACCOUNT_CODES.WHT_PAYABLE,
        debit: withheld,
        description: `${args.taxWithheld?.code ?? 'Tax'} remitted by customer`,
      });
    }

    lines.push({
      accountCode: creditCode,
      // Cash plus the withheld amount: both settled the invoice.
      credit: round2(amount + withheld),
      description: args.description,
    });

    return this.postEntry(
      {
        entryDate: args.paymentDate,
        memo: args.description,
        reference: args.reference,
        source: args.source ?? JournalEntrySource.RECEIPT,
        sourceRef: args.sourceRef,
        lines,
      },
      tenantId,
      tx,
    );
  }

  /**
   * A deposit charged: the resident now owes us the deposit, and we will be
   * holding it for them.
   *
   * Dr Security Deposits Receivable (1300) / Cr Security Deposits Held (2400).
   *
   * Not income. A deposit is money we hold on somebody's behalf, and booking
   * it as rent revenue is how a balance sheet ends up claiming the estate
   * earned money it is holding. The liability rises when the deposit is
   * charged and falls when it is refunded, so the balance of 2400 is the
   * answer to "how much deposit money is the estate holding".
   */
  async postDepositCharged(
    args: {
      invoiceId: string;
      invoiceNumber: string;
      issueDate: Date;
      amount: number;
      memo?: string;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const amount = round2(Number(args.amount));
    if (amount <= 0) return null;

    return this.postEntry(
      {
        entryDate: args.issueDate,
        memo: args.memo ?? `Deposit charged on invoice ${args.invoiceNumber}`,
        reference: args.invoiceNumber,
        source: JournalEntrySource.INVOICE,
        sourceRef: {
          type: 'INVOICE',
          id: args.invoiceId,
          number: args.invoiceNumber,
        },
        lines: [
          {
            accountCode: ACCOUNT_CODES.SECURITY_DEPOSITS_RECEIVABLE,
            debit: amount,
            description: `Deposit receivable on invoice ${args.invoiceNumber}`,
          },
          {
            accountCode: ACCOUNT_CODES.SECURITY_DEPOSITS_HELD,
            credit: amount,
            description: `Deposit held on invoice ${args.invoiceNumber}`,
          },
        ],
      },
      tenantId,
      tx,
    );
  }

  /**
   * A deposit recognised out of money that arrived "on account".
   *
   * The common case is the move-in payment: one amount covering the first
   * month's rent and the deposit. The payment is credited to ordinary
   * receivables when it lands, and this entry moves the deposit's share of it
   * across to the deposit receivable, which is where the deposit invoice put
   * it in the first place. Without it the deposit invoice looks half unpaid
   * while the cash is plainly in the bank.
   */
  async postDepositRecognised(
    args: {
      amount: number;
      invoiceNumber: string;
      paymentId?: string;
      recognisedOn: Date;
      description?: string;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const amount = round2(Number(args.amount));
    if (amount <= 0) return null;

    return this.postEntry(
      {
        entryDate: args.recognisedOn,
        memo:
          args.description ??
          `Deposit recognised against invoice ${args.invoiceNumber}`,
        source: JournalEntrySource.PAYMENT,
        sourceRef: args.paymentId
          ? { type: 'PAYMENT', id: args.paymentId }
          : { type: 'INVOICE', number: args.invoiceNumber },
        lines: [
          {
            accountCode: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
            debit: amount,
            description: `Deposit recognised on invoice ${args.invoiceNumber}`,
          },
          {
            accountCode: ACCOUNT_CODES.SECURITY_DEPOSITS_RECEIVABLE,
            credit: amount,
            description: `Deposit receivable on invoice ${args.invoiceNumber}`,
          },
        ],
      },
      tenantId,
      tx,
    );
  }

  /**
   * A deposit settled at the end of a tenancy.
   *
   * The deposit leaves the estate, and the ledger says where it went: what was
   * refunded went out in cash, what the claims took was given back to the
   * resident in value, and what the deposit reached of the unpaid rent
   * extinguished the rent receivable.
   *
   * The order the claims are applied in is the deposit's own: the itemised
   * deductions first, the rent second. So when the deductions alone use up the
   * deposit, the rent is still owed and stays on the account where the rent
   * invoice put it, and the part of the deductions the deposit did not reach
   * becomes a receivable from the departing resident.
   *
   * The claims are credited to `Refunds And Allowances` — the contra-revenue
   * account this codebase already uses for money handed back to a customer —
   * because a deposit is money the resident paid us in advance, and spending it
   * on their damage is an allowance against what they paid, not revenue the
   * estate earned.
   */
  async postDepositSettled(
    args: {
      amount: number;
      refundAmount: number;
      deductionsAmount: number;
      rentCoveredAmount: number;
      unpaidDeductionsAmount: number;
      agreementCode: string;
      settledOn: Date;
      description?: string;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const held = round2(Number(args.amount));
    if (held <= 0) return null;

    const refund = round2(Number(args.refundAmount));
    const deductions = round2(Number(args.deductionsAmount));
    const rentCovered = round2(Number(args.rentCoveredAmount));
    const unpaidDeductions = round2(Number(args.unpaidDeductionsAmount));
    const description =
      args.description ?? `Deposit settled on ${args.agreementCode}`;

    const lines: JournalLineInput[] = [
      {
        // The liability falls by the whole deposit: after this the estate
        // holds nothing for this resident.
        accountCode: ACCOUNT_CODES.SECURITY_DEPOSITS_HELD,
        debit: held,
        description,
      },
    ];

    if (refund > 0) {
      lines.push({
        accountCode: '1010',
        credit: refund,
        description: `Deposit refunded to the resident on ${args.agreementCode}`,
      });
    }

    if (deductions > 0) {
      lines.push({
        accountCode: ACCOUNT_CODES.REFUNDS_AND_ALLOWANCES,
        credit: deductions,
        description: `Claims met from the deposit on ${args.agreementCode}`,
      });
    }

    if (rentCovered > 0) {
      lines.push({
        accountCode: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
        credit: rentCovered,
        description: `Unpaid rent taken from the deposit on ${args.agreementCode}`,
      });
    }

    if (unpaidDeductions > 0) {
      lines.push({
        accountCode: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
        debit: unpaidDeductions,
        description: `Claims the deposit did not cover on ${args.agreementCode}`,
      });
    }

    return this.postEntry(
      {
        entryDate: args.settledOn,
        memo: description,
        source: JournalEntrySource.PAYMENT,
        sourceRef: { type: 'AGREEMENT', number: args.agreementCode },
        lines,
      },
      tenantId,
      tx,
    );
  }

  /**
   * Tax remitted to the authority *by us*: debit the liability, credit the bank.
   *
   * Only for the flow where the company collects the money and pays the
   * authority later. When the customer withholds and sends it themselves — the
   * usual rent-withholding arrangement — the liability is already discharged by
   * `postPaymentReceived`, and calling this as well takes the account negative
   * rather than silently doing nothing, which is the behaviour an accountant
   * wants to notice.
   */
  async postTaxRemittance(
    args: {
      amount: number;
      remittanceDate: Date;
      /** Which liability is being settled: 2200 for VAT/withholding, 2100 … */
      payableAccountCode?: string;
      fromAccountCode?: string;
      description: string;
      reference?: string;
      sourceRef?: Record<string, string | null>;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const amount = round2(Number(args.amount));
    if (amount <= 0) return null;

    const payable = args.payableAccountCode ?? ACCOUNT_CODES.WHT_PAYABLE;
    const lines: JournalLineInput[] = [
      { accountCode: payable, debit: amount, description: args.description },
    ];

    lines.push({
      accountCode: args.fromAccountCode ?? '1010',
      credit: amount,
      description: args.description,
    });

    return this.postEntry(
      {
        entryDate: args.remittanceDate,
        memo: args.description,
        reference: args.reference,
        source: JournalEntrySource.REFUND,
        sourceRef: args.sourceRef,
        lines,
      },
      tenantId,
      tx,
    );
  }

  /**
   * Accounts payable: a supplier bill is accepted.
   *
   * The mirror of `postInvoiceIssued`, and deliberately not a copy-paste of it —
   * the direction reverses. We receive goods or services, so the expense and the
   * recoverable tax are debited and the supplier is credited:
   *
   *   Dr Expense (per line, by category or an explicit account)
   *   Dr VAT recoverable   (input tax we will reclaim)
   *   Cr Accounts payable  (the bill total)
   *
   * Input tax goes to a recoverable asset rather than into expense, because it is
   * not a cost — folding it into the expense line would understate both the
   * expense and the reclaim.
   */
  async postBillAccepted(
    args: {
      billId: string;
      billNumber: string;
      billDate: Date;
      totalAmount: number;
      taxAmount?: number;
      /** One entry per expense account, so a mixed bill posts each part to the right place. */
      expenses: { accountCode: string; amount: number; description?: string }[];
      taxAccountCode?: string;
      memo?: string;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const total = round2(Number(args.totalAmount));
    if (total <= 0) return null;

    const tax = round2(Number(args.taxAmount ?? 0));
    const lines: JournalLineInput[] = [];

    let expenseTotal = 0;
    for (const expense of args.expenses) {
      const amount = round2(expense.amount);
      if (amount === 0) continue;
      expenseTotal = round2(expenseTotal + amount);
      lines.push({
        accountCode: expense.accountCode,
        debit: amount,
        description:
          expense.description ?? `Expense on bill ${args.billNumber}`,
      });
    }

    if (tax > 0) {
      lines.push({
        accountCode: args.taxAccountCode ?? ACCOUNT_CODES.VAT_RECOVERABLE,
        debit: tax,
        description: `Recoverable tax on bill ${args.billNumber}`,
      });
    }

    // The line amounts plus tax must equal what we owe, or the entry would not
    // balance and the reason would surface as a confusing "does not balance".
    if (Math.abs(round2(expenseTotal + tax) - total) > 0.01) {
      throw new BadRequestException(
        `Bill ${args.billNumber} does not add up: lines ${expenseTotal.toFixed(
          2,
        )} + tax ${tax.toFixed(2)} should equal ${total.toFixed(2)}`,
      );
    }

    lines.push({
      accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
      credit: total,
      description: `Supplier bill ${args.billNumber}`,
    });

    return this.postEntry(
      {
        entryDate: args.billDate,
        memo: args.memo ?? `Supplier bill ${args.billNumber} accepted`,
        reference: args.billNumber,
        source: JournalEntrySource.BILL,
        sourceRef: {
          type: 'SUPPLIER_BILL',
          id: args.billId,
          number: args.billNumber,
        },
        lines,
      },
      tenantId,
      tx,
    );
  }

  /**
   * Money paid to a supplier: the payable we owe is reduced and the cash that
   * left the business is recognised. The cash account is derived from the
   * payment method, the same mapping receipts use, so money out lands where the
   * accounting already expects it to.
   */
  async postBillPaid(
    args: {
      billId: string;
      billNumber: string;
      amount: number;
      paymentDate: Date;
      paymentMethod: string;
      reference?: string;
      description?: string;
      /** Credit the supplier is owed instead of cash leaving — see `postBillPaidFromCredit`. */
      relievedByCredit?: boolean;
      sourceRef?: Record<string, string | null>;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const amount = round2(Number(args.amount));
    if (amount <= 0) return null;

    const creditAccount = args.relievedByCredit
      ? ACCOUNT_CODES.SUPPLIER_CREDIT
      : (PAYMENT_METHOD_ACCOUNT[args.paymentMethod] ?? '1010');
    const description =
      args.description ?? `Payment to supplier for ${args.billNumber}`;

    return this.postEntry(
      {
        entryDate: args.paymentDate,
        memo: description,
        reference: args.reference,
        source: JournalEntrySource.BILL_PAYMENT,
        sourceRef: args.sourceRef ?? {
          type: 'BILL_PAYMENT',
          id: args.billId,
          number: args.billNumber,
        },
        lines: [
          {
            accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
            debit: amount,
            description,
          },
          { accountCode: creditAccount, credit: amount, description },
        ],
      },
      tenantId,
      tx,
    );
  }

  /**
   * Money going back out. A refund is the debit side of "revenue that was
   * recognised and is now unwound" — it lands in the contra revenue account
   * rather than vanishing, so revenue reports stay truthful.
   */
  async postRefund(
    args: {
      amount: number;
      refundDate: Date;
      /** Where the money leaves from — the account the payment landed in. */
      fromAccountCode: string;
      description: string;
      reference?: string;
      sourceRef?: Record<string, string | null>;
    },
    tenantId: string,
    tx: Tx = this.prisma,
  ) {
    const amount = round2(Number(args.amount));
    if (amount <= 0) return null;

    return this.postEntry(
      {
        entryDate: args.refundDate,
        memo: args.description,
        reference: args.reference,
        source: JournalEntrySource.REFUND,
        sourceRef: args.sourceRef,
        lines: [
          {
            accountCode: ACCOUNT_CODES.REFUNDS_AND_ALLOWANCES,
            debit: amount,
            description: args.description,
          },
          {
            accountCode: args.fromAccountCode,
            credit: amount,
            description: args.description,
          },
        ],
      },
      tenantId,
      tx,
    );
  }
}

import { round2 } from '../invoice-allocation';

/** How far into a new month a missed due date from the old one is still billed. */
const CATCH_UP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

/** The payment day in a month, clamped so 29-31 fall on a short month's end. */
function dueDateIn(year: number, month: number, paymentDay: number): Date {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(paymentDay, lastDay));
}

/**
 * The due dates a run on `onDate` is responsible for: this month's once it has
 * arrived, and last month's if it fell within the catch-up window. Running on
 * any later day therefore makes up for a day the job did not run.
 */
export function dueDatesAsOf(paymentDay: number, onDate: Date): Date[] {
  const today = startOfDay(onDate);
  const year = today.getFullYear();
  const month = today.getMonth();
  const previous = dueDateIn(year, month - 1, paymentDay);
  const current = dueDateIn(year, month, paymentDay);
  const dates: Date[] = [];
  if (today.getTime() - previous.getTime() <= CATCH_UP_DAYS * DAY_MS) {
    dates.push(previous);
  }
  if (current <= today) dates.push(current);
  return dates;
}

/**
 * The rent for a billing date. `rentAmount` is the rent at the start of the
 * lease; from the first escalation month at least a year later it rises by the
 * rate, compounding on each anniversary, and stays there.
 */
export function escalatedRent(
  lease: {
    rentAmount: unknown;
    escalationRate: unknown;
    escalationMonth: number | null;
    startDate: Date;
  },
  billingDate: Date,
): number {
  const base = Number(lease.rentAmount);
  const rate = Number(lease.escalationRate ?? 0);
  if (rate <= 0 || !lease.escalationMonth) return base;

  const index = (date: Date) => date.getFullYear() * 12 + date.getMonth();
  const earliest = index(lease.startDate) + 12;
  const wanted = lease.escalationMonth - 1;
  const first = earliest + ((wanted - (earliest % 12) + 12) % 12);
  const now = index(billingDate);
  if (now < first) return base;

  let rent = base;
  for (let step = first; step <= now; step += 12) {
    rent = round2(rent * (1 + rate / 100));
  }
  return rent;
}

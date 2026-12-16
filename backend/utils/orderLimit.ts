// Plan ki monthly order window. lib/plans.ts ke planWindow jaisa hi hisaab, server ke liye.
// Saari dates India (IST) ke din hain; wapas UTC ISO string milti hai taaki orders.created_at se compare ho sake.

const IST_MS = 5.5 * 60 * 60 * 1000;

const addMonths = (base: Date, count: number) => {
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth() + count;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(base.getUTCDate(), last)));
};

const istMidnight = (d: Date) => new Date(d.getTime() - IST_MS).toISOString();

export function orderWindow(months: number, days: number, expiresAt: string, now = new Date()) {
  const expiry = new Date(`${expiresAt.slice(0, 10)}T00:00:00Z`);
  const plusDays = (n: number) => new Date(expiry.getTime() + n * 24 * 60 * 60 * 1000);

  if (months === 0) return { from: istMidnight(plusDays(-days)), to: istMidnight(plusDays(1)) };

  const start = addMonths(expiry, -months);
  const today = new Date(now.getTime() + IST_MS);
  let i = 0;
  while (i < months - 1 && addMonths(start, i + 1) <= today) i++;
  return { from: istMidnight(addMonths(start, i)), to: istMidnight(addMonths(start, i + 1)) };
}

export function debt(driver: { createdAt: Date; monthlyFee: number | null; payments: { period: string; amount: number }[] }, now = new Date()) {
  const fee = driver.monthlyFee ?? 0;
  const months: string[] = [];
  let amount = 0;
  for (let year = driver.createdAt.getUTCFullYear(), month = driver.createdAt.getUTCMonth();
    year < now.getUTCFullYear() || (year === now.getUTCFullYear() && month <= now.getUTCMonth());
    month++) {
    if (month === 12) { month = 0; year++; }
    const period = `${year}-${String(month + 1).padStart(2, '0')}`;
    const pending = Math.max(0, fee - (driver.payments.find((p) => p.period === period)?.amount ?? 0));
    if (pending) { months.push(period); amount += pending; }
  }
  return { months, amount, overdue: amount > 0 };
}

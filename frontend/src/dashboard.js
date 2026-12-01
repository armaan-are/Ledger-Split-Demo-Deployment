export function expenseShare(expense, userId) {
  if (expense.group_id === null) return expense.amount_cents;
  return expense.splits.find(split => split.user_id === userId)?.share_cents ?? 0;
}

export function dailySpending(month, expenses, userId) {
  const end = new Date(`${month}-28T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const days = Array.from({ length: end.getUTCDate() }, (_, index) => ({
    day: index + 1, personal: 0, shared: 0,
  }));

  for (const expense of expenses) {
    if (expense.date.slice(0, 7) !== month) continue;
    const day = days[Number(expense.date.slice(8)) - 1];
    const type = expense.group_id === null ? 'personal' : 'shared';
    day[type] += expenseShare(expense, userId);
  }

  const peak = Math.max(0, ...days.map(day => day.personal + day.shared));
  const target = Math.max(1, peak / 3);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].find(factor => factor * magnitude >= target) * magnitude;
  return { days, ticks: [3 * step, 2 * step, step, 0] };
}

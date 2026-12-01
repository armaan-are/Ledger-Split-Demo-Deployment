export function roundUpSplit(amountCents, memberCount) {
  const shareCents = Math.ceil(amountCents / memberCount);
  return { shareCents, charityCents: shareCents * memberCount - amountCents };
}

export function charitySetAside(expense) {
  const collected = expense.splits.reduce((sum, split) => sum + split.share_cents, 0);
  return Math.max(0, collected - expense.amount_cents);
}

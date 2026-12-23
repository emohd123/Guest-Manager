/** What a buyer reads when a promo code has no tickets left, or fewer than they asked for. */
export function promoLimitMessage(maxTickets: number | null, usedTickets: number | null) {
  const left = Math.max(0, (maxTickets ?? 0) - (usedTickets ?? 0));
  if (!left) return "This promo code has been used up.";
  return `This promo code is limited to ${left} more ${left === 1 ? "ticket" : "tickets"}.`;
}

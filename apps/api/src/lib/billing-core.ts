/** Single authoritative bill calculation used by billing, payments, shifts and reports. */
export interface MoneyLine {
  subtotal: number;
  adjustmentTotal: number;
}
export interface PaymentLine {
  status: string;
  amount: number;
}
export interface BillTotals {
  total: number;
  paid: number;
  pending: number;
  balance: number;
  overage: number;
}

export function computeBillTotals(orders: MoneyLine[], payments: PaymentLine[]): BillTotals {
  const total = orders.reduce((sum, order) => sum + order.subtotal + order.adjustmentTotal, 0);
  const paid = payments
    .filter((payment) => payment.status === 'PAID')
    .reduce((sum, payment) => sum + payment.amount, 0);
  const pending = payments
    .filter((payment) => payment.status === 'PENDING_VERIFICATION')
    .reduce((sum, payment) => sum + payment.amount, 0);
  return {
    total,
    paid,
    pending,
    balance: Math.max(0, total - paid),
    overage: Math.max(0, paid - total),
  };
}

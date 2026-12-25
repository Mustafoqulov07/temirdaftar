import { round2, debtTotalOf, netDebtOf, allocatePaymentsFIFO } from './debt-math';

describe('debt-math', () => {
  it('round2 rounds to 2 decimals', () => {
    expect(round2(1.006)).toBe(1.01);
    expect(round2(2.3456)).toBe(2.35);
    expect(round2(10)).toBe(10);
  });

  it('debtTotalOf sums quantity * pricePerUnit', () => {
    const items = [
      { quantity: 2, pricePerUnit: 1000 },
      { quantity: 1.5, pricePerUnit: 500 },
    ];
    expect(debtTotalOf(items)).toBe(2750);
  });

  it('netDebtOf subtracts payments from debts', () => {
    const debts = [{ id: 'd1', createdAt: new Date(), items: [{ quantity: 2, pricePerUnit: 1000 }] }];
    const payments = [{ amount: 500 }];
    expect(netDebtOf(debts as any, payments as any)).toBe(1500);
  });

  it('netDebtOf can be negative for overpayment', () => {
    const debts = [{ id: 'd1', createdAt: new Date(), items: [{ quantity: 1, pricePerUnit: 100 }] }];
    const payments = [{ amount: 200 }];
    expect(netDebtOf(debts as any, payments as any)).toBe(-100);
  });

  it('allocatePaymentsFIFO marks oldest debt paid first', () => {
    const d1 = { id: 'd1', createdAt: new Date('2024-01-01'), items: [{ quantity: 1, pricePerUnit: 100 }] };
    const d2 = { id: 'd2', createdAt: new Date('2024-02-01'), items: [{ quantity: 1, pricePerUnit: 100 }] };
    const alloc = allocatePaymentsFIFO([d2, d1] as any, 150);
    expect(alloc.get('d1')?.isPaid).toBe(true);
    expect(alloc.get('d1')?.paidPortion).toBe(100);
    expect(alloc.get('d2')?.isPaid).toBe(false);
    expect(alloc.get('d2')?.paidPortion).toBe(50);
  });

  it('allocatePaymentsFIFO handles zero payment', () => {
    const d1 = { id: 'd1', createdAt: new Date(), items: [{ quantity: 1, pricePerUnit: 100 }] };
    const alloc = allocatePaymentsFIFO([d1] as any, 0);
    expect(alloc.get('d1')?.isPaid).toBe(false);
    expect(alloc.get('d1')?.paidPortion).toBe(0);
  });
});
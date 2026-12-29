// Hodimning o'z puli: savdosi va undirgan qarzi, to'lov turlari bo'yicha. Mobil ilovadagi hisob bilan bir xil.
import { exactSum } from "@/lib/money";

type Kind = "cash" | "card" | "transfer" | "debt";
const KINDS = ["cash", "card", "transfer", "debt"] as const;
export type ShopSale = { returnOf: number | null; cashierId: number | null; totalAmount: number; paymentType: string; cashAmount: number; cardAmount: number; transferAmount: number; debtAmount: number };
export type CafeSale = { cashierId: number | null; status: string; totalAmount: number; paymentType: string; paymentSplit: Partial<Record<Kind, number>> | null };
export type Collected = { userId: number | null; total: number; cash: number; card: number; transfer: number };
type Line = { total: number; back: boolean; parts: Record<Kind, string> };

/** Qismlar chek summasiga yetmasa (bo'linmasi yozilmagan chek), qolgani chekning to'lov turiga o'tadi. */
function line(total: number, type: string, split: Partial<Record<Kind, number>>, back = false): Line {
  const parts = Object.fromEntries(KINDS.map(k => [k, exactSum([split[k] ?? 0])])) as Record<Kind, string>;
  const rest = exactSum([total, ...KINDS.map(k => [parts[k], -1])]);
  if (rest !== "0") { const k = KINDS.find(x => x === type) ?? "cash"; parts[k] = exactSum([parts[k], rest]); }
  return { total, back, parts };
}
export const shopLines = (sales: ShopSale[], userId?: number) => sales.filter(s => s.cashierId === userId)
  .map(s => line(s.totalAmount, s.paymentType, { cash: s.cashAmount, card: s.cardAmount, transfer: s.transferAmount, debt: s.debtAmount }, !!s.returnOf));
export const cafeLines = (orders: CafeSale[], userId?: number) => orders.filter(o => o.cashierId === userId && ["completed", "debt"].includes(o.status))
  .map(o => line(o.totalAmount, o.paymentType, o.paymentSplit ?? {}));

export function staffMoney(lines: Line[], collectors: Collected[], userId?: number) {
  const mine = collectors.filter(c => c.userId === userId);
  const sold = { total: exactSum(lines.map(l => l.total)), ...Object.fromEntries(KINDS.map(k => [k, exactSum(lines.map(l => l.parts[k]))])) as Record<Kind, string> };
  const got = (k: "total" | "cash" | "card" | "transfer") => exactSum(mine.map(c => c[k]));
  const collected = { total: got("total"), cash: got("cash"), card: got("card"), transfer: got("transfer") };
  const both = (k: "cash" | "card" | "transfer") => exactSum([sold[k], collected[k]]);
  const received = { cash: both("cash"), card: both("card"), transfer: both("transfer") };
  const back = lines.filter(l => l.back);
  return { sold, collected, received: { ...received, total: exactSum(Object.values(received)) }, count: lines.length - back.length, returned: exactSum(back.map(l => [l.total, -1])) };
}

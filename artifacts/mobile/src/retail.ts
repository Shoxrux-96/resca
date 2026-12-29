// Do'kon ekranlarining umumiy turlari va hisoblari
import type { Product } from "./api.ts";
import { exactSum, roundTiyin } from "./money.ts";
import { isCafe } from "./roles.ts";
import { LOW_STOCK_LIMIT } from "./stock.ts";
import { tr } from "./i18n.ts";

export type Order = {
  id: number; name: string; phone: string | null; address: string | null; latitude: number | null; longitude: number | null;
  isNew: boolean; deliveryType: string; notes: string | null; status: string; source: string; courierName: string | null; totalAmount: number; createdAt: string;
  items: { name: string; quantity: number; unit: string; price: number; total: number }[];
};
export const STATUS: Record<string, { label: string; color: string }> = {
  new: { label: tr("Yangi"), color: "#1D4ED8" },
  accepted: { label: tr("Qabul qilindi"), color: "#B45309" },
  preparing: { label: tr("Tayyorlanmoqda"), color: "#B45309" }, // faqat kafeda
  ready: { label: tr("Tayyor"), color: "#0F766E" },
  delivering: { label: tr("Yo'lda"), color: "#7E22CE" },
  delivered: { label: tr("Topshirildi"), color: "#047857" },
  cancelled: { label: tr("Bekor qilindi"), color: "#B91C1C" },
};
/** Tugmadagi so'z: hodim nima qilishini aytadi */
export const ACTION: Record<string, string> = { accepted: tr("Qabul qilish"), preparing: tr("Oshxonaga berish"), ready: tr("Tayyor bo'ldi"), delivering: tr("Yo'lga chiqdi"), delivered: tr("Topshirildi"), cancelled: tr("Bekor qilish") };

/** Serverdagi NEXT (customer_orders.py) bilan bir xil bo'lsin; ruxsatni baribir server tekshiradi. */
export function nextStatuses(o: Order, role: string): string[] {
  const delivery = o.deliveryType === "delivery";
  if (isCafe(role)) { // serverdagi CHANGES (online_orders.py) bilan bir xil bo'lsin
    const boss = role === "admin";
    const next = { new: "accepted", accepted: "preparing", preparing: boss || role === "kassir" ? "ready" : "", ready: delivery ? "delivering" : "delivered", delivering: "delivered" }[o.status];
    return [...(next ? [next] : []), ...(o.status === "new" || (boss && next) ? ["cancelled"] : [])];
  }
  if (role === "warehouse_delivery") return o.status === "ready" ? ["delivering"] : o.status === "delivering" ? ["delivered"] : [];
  if (role !== "shop_kassir" && role !== "shop_admin") return [];
  if (o.status === "new") return ["accepted", "cancelled"];
  if (o.status === "accepted") return ["ready", "cancelled"];
  if (o.status === "ready") return [...(delivery ? ["delivering"] : []), "delivered", "cancelled"];
  if (o.status === "delivering") return ["delivered", "cancelled"];
  return [];
}

export type SaleItem = { id: number; productName: string; quantity: number; unitPrice: number; total: number; returnedQuantity: number; returnedAmount: number };
export type Sale = {
  id: number; venueId: number; returnOf: number | null; cashierId: number | null; cashierName: string | null; customerName: string | null; debtCustomerName: string | null;
  totalAmount: number; discountAmount: number; promoCode: string | null; paymentType: string; cashAmount: number; cardAmount: number; transferAmount: number; debtAmount: number;
  notes: string | null; createdAt: string; items: SaleItem[]; place?: string; serviceAmount?: number; // kafeda stol va xizmat haqi (totalAmount ichida)
};
export type Collected = { userId: number | null; userName: string | null; count: number; total: number; cash: number; card: number; transfer: number };
export type DebtPayment = { id: number; customerName: string; customerPhone: string | null; amount: number; method: string; userId: number | null; userName: string | null; createdAt: string };
export type Collections = { collectors: Collected[]; payments: DebtPayment[] };
export const PAY: Record<string, string> = { cash: tr("Naqd"), card: tr("Karta"), transfer: tr("O'tkazma"), mixed: tr("Aralash"), debt: tr("Qarz") };
export const METHODS = [["cash", tr("Naqd")], ["card", tr("Karta")], ["transfer", tr("O'tkazma")]] as const;
export type Method = "cash" | "card" | "transfer";

export function checkNumber(id: number) {
  const L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return L[id % 26] + L[Math.floor(id / 26) % 26] + String(id % 100000).padStart(5, "0");
}

type Money4 = Record<Method | "debt", string>;
const KEYS = ["cash", "card", "transfer", "debt"] as const;
/** Bitta chek puli to'lov turlari bo'yicha. Eski cheklarda bo'linmasi yozilmagan: qolgani chekning to'lov turiga o'tadi. */
export function paidParts(s: Sale): Money4 {
  const parts: Money4 = { cash: exactSum([s.cashAmount]), card: exactSum([s.cardAmount]), transfer: exactSum([s.transferAmount]), debt: exactSum([s.debtAmount]) };
  const rest = exactSum([s.totalAmount, ...KEYS.map(k => [parts[k], -1])]);
  if (rest !== "0") {
    const key = KEYS.find(k => k === s.paymentType) ?? "cash";
    parts[key] = exactSum([parts[key], rest]);
  }
  return parts;
}

/** Savdo va undirilgan qarz: jami va to'lov turlari bo'yicha. Vozvrat ayirilgan. */
export function moneyOf(sales: Sale[], debts: Omit<Collected, "userId">[]) {
  const parts = sales.map(paidParts), sum = (k: keyof Money4) => exactSum(parts.map(p => p[k])), got = (k: Method | "total") => exactSum(debts.map(d => d[k]));
  const sold = { total: exactSum(sales.map(s => s.totalAmount)), cash: sum("cash"), card: sum("card"), transfer: sum("transfer"), debt: sum("debt") };
  const collected = { total: got("total"), cash: got("cash"), card: got("card"), transfer: got("transfer") };
  const both = (k: Method) => exactSum([sold[k], collected[k]]);
  const received = { cash: both("cash"), card: both("card"), transfer: both("transfer") };
  return {
    sold, collected, received: { ...received, total: exactSum([received.cash, received.card, received.transfer]) },
    count: sales.filter(s => !s.returnOf).length, returns: sales.filter(s => s.returnOf).length, returned: exactSum(sales.filter(s => s.returnOf).map(s => [s.totalAmount, -1])),
  };
}
export type StaffMoney = ReturnType<typeof moneyOf>;

/** Har bir hodimning kunlik savdosi va undirgan qarzi. Ko'p pul olib kelgani birinchi. */
export function staffDay(sales: Sale[], collectors: Collected[]) {
  const ids = [...new Set([...sales.map(s => s.cashierId), ...collectors.map(c => c.userId)])];
  return ids.map(id => {
    const mine = sales.filter(s => s.cashierId === id), debts = collectors.filter(c => c.userId === id);
    return { id, name: mine[0]?.cashierName || debts[0]?.userName || tr("Noma'lum"), ...moneyOf(mine, debts) };
  }).sort((a, b) => Number(exactSum([b.sold.total, b.collected.total])) - Number(exactSum([a.sold.total, a.collected.total])));
}

/** Kassirning bugungi puli: saytdagi "Kassa paneli" bilan bir xil. */
export function cashierDay(all: Sale[], collectors: Collected[], userId: number) {
  const sales = all.filter(s => s.cashierId === userId);
  return { sales, ...moneyOf(sales, collectors.filter(c => c.userId === userId)) };
}

export const leftToReturn = (i: SaleItem) => Number(exactSum([i.quantity, [i.returnedQuantity, -1]]));
/** Serverdagi hisob bilan bir xil: hammasi qaytsa, to'langan pul tiyinigacha qaytadi. */
export const refundOf = (i: SaleItem, qty: number) => roundTiyin(roundTiyin(i.total * (i.returnedQuantity + qty) / i.quantity) - i.returnedAmount);

export type Delivery = { id: number; name: string; address: string | null; totalAmount: number; paymentType: string; at: string };
export type Added = { productId: number; name: string; unit: string; quantity: number; isNew: boolean; at: string };
export type MyWork = { deliveries: Delivery[]; added: Added[] };

function daysLeft(date?: string | null) {
  if (!date) return null;
  const [y, m, d] = date.slice(0, 10).split("-").map(Number), now = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}
export const dayText = (n: number) => (n < 0 ? tr("{0} kun oldin o'tgan", -n) : n === 0 ? tr("Bugun tugaydi") : tr("{0} kun qoldi", n));

/** E'tibor kerak bo'lgan mahsulotlar: kam qolgan, tugagan, muddati yaqin yoki o'tgan. */
export function stockAttention(products: Product[]) {
  const low = products.filter(p => (p.stock ?? 0) <= LOW_STOCK_LIMIT).sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0));
  const expiring = products.flatMap(p => { const left = daysLeft(p.expiryDate); return left !== null && left <= 7 && (p.stock ?? 0) > 0 ? [{ ...p, left }] : []; })
    .sort((a, b) => a.left - b.left);
  return { low, out: low.filter(p => (p.stock ?? 0) <= 0).length, expiring, expired: expiring.filter(p => p.left < 0).length };
}

// Kafe ekranlarining umumiy turlari va hisoblari (React'siz)
import { payment, type Pay } from "./cart.ts";
import { exactSum, roundTiyin } from "./money.ts";
import type { Order, Sale } from "./retail.ts";
import { tr } from "./i18n.ts";

export type CafeItem = { id: number; productId: number; productName: string; quantity: number; unitPrice: number; discountPct: number; total: number; batchNumber: number | null; itemStatus: string; sentAt: string | null };
export type CafeOrder = {
  id: number; tableId: number | null; tableNumber: number | null; roomId: number | null; roomName: string | null; waiterId: number | null; waiterName: string | null;
  totalAmount: number; servicePct: number; /** totalAmount ichida */ serviceAmount: number; status: string; waiterClosed: boolean; notes: string | null; createdAt: string; items: CafeItem[];
};
export type Room = { id: number; name: string; isActive: boolean };
export type Table = { id: number; number: number; name: string | null; roomId: number | null; capacity: number | null; isActive: boolean };
export type Booking = { id: number; roomId: number; tableId: number | null; customerName: string; customerPhone: string | null; startAt: string; endAt: string; status: string };
export type CafeWork = { orders: number; total: string; /** Xizmat haqi, total ichida */ service: string; byPayment: Record<string, string>; dishes: { productId: number; productName: string; totalSold: number; revenue: number }[] };

export type OnlineOrder = {
  id: number; customerName: string; customerPhone: string | null; customerAddress: string | null; latitude: number | null; longitude: number | null; totalAmount: number; status: string;
  deliveryType: string; notes: string | null; courierName: string | null; createdAt: string; items: { name: string; quantity: number; price: number }[];
};
/** Do'kondagi buyurtma bilan bir xil shaklda: ro'yxat, chek va xarita ekranlari umumiy. */
export const asOrder = (o: OnlineOrder): Order => ({
  id: o.id, name: o.customerName, phone: o.customerPhone, address: o.customerAddress, latitude: o.latitude, longitude: o.longitude, isNew: false, deliveryType: o.deliveryType, notes: o.notes,
  status: o.status, source: "online", courierName: o.courierName, totalAmount: o.totalAmount, createdAt: o.createdAt,
  items: o.items.map(i => ({ ...i, unit: tr("ta"), total: roundTiyin(i.price * i.quantity) })),
});

type Split = Partial<Record<"cash" | "card" | "transfer" | "debt", number>>;
export type PaidOrder = {
  id: number; venueId: number; cashierId: number | null; cashierName: string | null; customerName: string | null; totalAmount: number; serviceAmount?: number; paymentType: string; paymentSplit: Split | null;
  status: string; source: string; notes: string | null; createdAt: string; items?: { productName: string; quantity: number; unitPrice: number; total: number }[];
};
/** To'langan buyurtma do'kon savdosi shaklida: hisob-kitob va chek umumiy. */
export function asSale(o: PaidOrder, place?: string): Sale {
  const s = o.paymentSplit ?? { [o.paymentType]: o.totalAmount }, kinds = (["cash", "card", "transfer"] as const).filter(k => s[k]);
  return {
    id: o.id, venueId: o.venueId, returnOf: null, cashierId: o.cashierId, cashierName: o.cashierName, customerName: o.customerName, debtCustomerName: null, totalAmount: o.totalAmount, discountAmount: 0, promoCode: null,
    paymentType: s.debt ? "debt" : kinds.length > 1 ? "mixed" : o.paymentType, cashAmount: s.cash ?? 0, cardAmount: s.card ?? 0, transferAmount: s.transfer ?? 0, debtAmount: s.debt ?? 0, notes: o.notes, createdAt: o.createdAt, place, serviceAmount: o.serviceAmount,
    items: (o.items ?? []).map((i, id) => ({ id, ...i, returnedQuantity: 0, returnedAmount: 0 })),
  };
}
export const paidOnly = (orders: PaidOrder[]) => orders.filter(o => o.status === "completed" || o.status === "debt").map(o => asSale(o));

/** To'lov oynasidagi summalar server kutgan shaklda: qismlar yig'indisi hisobga teng, qaytim naqddan ayirilgan. */
export function cafePayment(pay: Pay, total: number) {
  const p = payment(pay, total), cash = pay.mode === "mixed" ? roundTiyin(p.cash - p.change) : p.cash;
  const split: Split = { cash, card: p.card, transfer: p.transfer, debt: p.debt };
  return { paymentType: p.debt > 0 ? "debt" : (["cash", "card", "transfer"] as const).reduce((a, b) => (split[b]! > split[a]! ? b : a)), paymentSplit: split };
}

/** Bitta hisob: stoldagi kassaga topshirilgan (yoki hali ochiq) buyurtmalar birga, stolsizi alohida. */
export type Bill = { key: string; orders: CafeOrder[]; closed: boolean; total: number; service: number };
export function bills(orders: CafeOrder[]): Bill[] {
  const out = new Map<string, CafeOrder[]>();
  for (const o of orders) { const key = `${o.tableId ? `t${o.tableId}` : `o${o.id}`}-${o.waiterClosed}`; out.set(key, [...(out.get(key) ?? []), o]); }
  return [...out].map(([key, list]) => ({ key, orders: list, closed: list[0].waiterClosed, total: Number(exactSum(list.map(o => o.totalAmount))), service: Number(exactSum(list.map(o => o.serviceAmount))) }));
}

/** Tortilgan taom (0,35 kg) bo'linmaydi: to'liq to'lanadi yoki to'liq olib tashlanadi. */
export const weighed = (quantity: number) => !Number.isInteger(quantity);

export type Line = { itemId: number; name: string; quantity: number; unitPrice: number; total: number };
export type Selection = { lines: Line[]; total: number; service: number };
export const everything = (b: Bill): Record<number, number> => Object.fromEntries(b.orders.flatMap(o => o.items).map(i => [i.id, i.quantity]));

/** Tanlangan taomlar summasi, serverdagi hisob bilan bir xil: xizmat haqi har buyurtmaning o'z foizida. */
export function pick(b: Bill, chosen: Record<number, number>): Selection {
  const lines: Line[] = [], totals: number[] = [], services: number[] = [], sum = (v: number[]) => Number(exactSum(v));
  for (const o of b.orders) {
    const mine = o.items.filter(i => chosen[i.id]).map(i => {
      const quantity = chosen[i.id], left = roundTiyin(i.unitPrice * (i.quantity - quantity) * (100 - i.discountPct) / 100);
      return { itemId: i.id, name: i.productName, quantity, unitPrice: i.unitPrice, total: roundTiyin(i.total - left) };
    });
    if (!mine.length) continue;
    const whole = o.items.every(i => chosen[i.id] === i.quantity), dishes = sum(mine.map(l => l.total)), service = whole ? o.serviceAmount : roundTiyin(dishes * o.servicePct / 100);
    lines.push(...mine); services.push(service); totals.push(whole ? o.totalAmount : sum([dishes, service]));
  }
  return { lines, total: sum(totals), service: sum(services) };
}

/** Bir martada oshxonaga ketgan taomlar */
export type Batch = { key: string; order: CafeOrder; number: number; status: string; sentAt: string | null; items: CafeItem[] };

export const BATCH: Record<string, { label: string; color: string }> = {
  draft: { label: tr("Yuborilmagan"), color: "#6B7280" },
  sent: { label: tr("Oshxonada"), color: "#1D4ED8" },
  preparing: { label: tr("Tayyorlanmoqda"), color: "#B45309" },
  ready: { label: tr("Tayyor"), color: "#047857" },
  served: { label: tr("Uzatildi"), color: "#6B7280" },
};

export function batches(orders: CafeOrder[]): Batch[] {
  const out = new Map<string, Batch>();
  for (const order of orders) for (const item of order.items) {
    if (item.batchNumber == null) continue;
    const key = `${order.id}-${item.batchNumber}`;
    const batch = out.get(key) ?? { key, order, number: item.batchNumber, status: item.itemStatus, sentAt: item.sentAt, items: [] };
    batch.items.push(item);
    out.set(key, batch);
  }
  return [...out.values()].sort((a, b) => (a.sentAt ?? a.order.createdAt).localeCompare(b.sentAt ?? b.order.createdAt));
}
export const drafts = (orders: CafeOrder[]) => orders.flatMap(o => o.items.filter(i => i.batchNumber == null));

export const place = (o: CafeOrder) => [o.tableNumber ? tr("Stol {0}", o.tableNumber) : null, o.roomName].filter(Boolean).join(" · ") || tr("Buyurtma № {0}", o.id);
export const minutes = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
export const ago = (min: number) => (min < 1 ? tr("hozir") : min < 60 ? tr("{0} daqiqa", min) : tr("{0} soat {1} daqiqa", Math.floor(min / 60), min % 60));

export type TableState = "free" | "mine" | "other" | "paying" | "booked";
/** `orders` faqat ofitsiantning o'ziniki; `busy` hamma ofitsiantlar band qilgan stollar. */
export function tableState(table: Table, orders: CafeOrder[], busy: number[], bookings: Booking[], now: number): TableState {
  const mine = orders.filter(o => o.tableId === table.id);
  if (mine.some(o => !o.waiterClosed)) return "mine";
  if (busy.includes(table.id)) return "other";
  if (mine.length) return "paying";
  return bookingNow(table, bookings, now) ? "booked" : "free";
}
export const bookingNow = (table: Table, bookings: Booking[], now: number) => bookings.find(b => b.status === "active"
  && (b.tableId === table.id || (b.tableId == null && b.roomId === table.roomId)) && new Date(b.startAt).getTime() <= now && now <= new Date(b.endAt).getTime());

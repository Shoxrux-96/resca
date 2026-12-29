import type { ActiveOrder } from "@workspace/api-client-react";
import { exactSum, roundTiyin } from "@/lib/money";
import { tr } from "@/lib/i18n";

/** Bitta hisob: stoldagi kassaga topshirilgan (yoki hali ochiq) buyurtmalar birga, stolsizi alohida. */
export type Bill = { key: string; orders: ActiveOrder[]; closed: boolean; total: number; service: number };

const sum = (values: number[]) => Number(exactSum(values));

export function bills(orders: ActiveOrder[]): Bill[] {
  const out = new Map<string, ActiveOrder[]>();
  for (const o of orders) {
    const key = `${o.tableId ? `t${o.tableId}` : `o${o.id}`}-${o.waiterClosed}`;
    out.set(key, [...(out.get(key) ?? []), o]);
  }
  return [...out].map(([key, list]) => ({
    key, orders: list.sort((a, b) => a.id - b.id), closed: list[0].waiterClosed,
    total: sum(list.map((o) => o.totalAmount)), service: sum(list.map((o) => o.serviceAmount)),
  }));
}

export const place = (o: ActiveOrder) =>
  [o.tableNumber ? tr("Stol {0}", o.tableNumber) : null, o.roomName].filter(Boolean).join(" · ") || tr("Buyurtma № {0}", o.id);

/** Tortilgan taom (0,35 kg) bo'linmaydi: to'liq to'lanadi yoki to'liq olib tashlanadi. */
export const weighed = (quantity: number) => !Number.isInteger(quantity);

export type BillLine = { itemId: number; name: string; quantity: number; price: number; total: number };
export type Selection = { lines: BillLine[]; total: number; service: number };

/** Tanlangan taomlar summasi, serverdagi hisob bilan bir xil: xizmat haqi har buyurtmaning o'z foizida. */
export function pick(bill: Bill, chosen: Record<number, number>): Selection {
  const lines: BillLine[] = [];
  const totals: number[] = [];
  const services: number[] = [];
  for (const o of bill.orders) {
    const mine = o.items.flatMap((i) => {
      const quantity = chosen[i.id] ?? 0;
      if (!quantity) return [];
      const left = roundTiyin((i.unitPrice * (i.quantity - quantity) * (100 - i.discountPct)) / 100);
      return [{ itemId: i.id, name: i.productName, quantity, price: i.unitPrice, total: roundTiyin(i.total - left) }];
    });
    if (!mine.length) continue;
    const whole = o.items.every((i) => chosen[i.id] === i.quantity);
    const dishes = sum(mine.map((l) => l.total));
    const service = whole ? o.serviceAmount : roundTiyin((dishes * o.servicePct) / 100);
    lines.push(...mine);
    services.push(service);
    totals.push(whole ? o.totalAmount : sum([dishes, service]));
  }
  return { lines, total: sum(totals), service: sum(services) };
}

export const everything = (bill: Bill) => Object.fromEntries(bill.orders.flatMap((o) => o.items).map((i) => [i.id, i.quantity]));
export const cooking = (bill: Bill, chosen: Record<number, number>) =>
  bill.orders.some((o) => o.items.some((i) => chosen[i.id] && ["sent", "preparing"].includes(i.itemStatus ?? "")));

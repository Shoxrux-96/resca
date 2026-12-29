// Telefonda aytilgan buyurtmani yozib olish: saytdagi new-order-dialog.tsx bilan bir xil bo'lsin
import type { Product } from "./api.ts";
import { exactSum, formatNumber } from "./money.ts";
import { num } from "./product-form.ts";
import type { Order } from "./retail.ts";
import { stockText } from "./stock.ts";
import { tr, trv } from "./i18n.ts";

export type OrderRow = { key: number; product: Product | null; byPack: boolean; quantity: string; price: string };
export type OrderForm = { name: string; phone: string; address: string; notes: string; delivery: "delivery" | "pickup"; rows: OrderRow[] };
const tiyin = (n: number) => Math.floor(Number((n * 100).toFixed(4)) + 0.5) / 100; // serverdagi hisob bilan bir xil
export const canPack = (p: Product) => !!p.packUnit && p.packUnit !== p.unit && (p.packSize ?? 1) > 1 && !p.isScale;
const priceOf = (p: Product, byPack: boolean) => String(byPack ? p.packPrice || tiyin(p.price * p.packSize!) : p.price);
export const orderRow = (key: number, p: Product): OrderRow => ({ key, product: p, byPack: false, quantity: "1", price: priceOf(p, false) });
export const setPack = (r: OrderRow, byPack: boolean): OrderRow => ({ ...r, byPack, price: r.product ? priceOf(r.product, byPack) : r.price });
export const rowUnit = (r: OrderRow) => (r.byPack ? r.product?.packUnit : r.product?.unit) || "dona";
export const rowTotal = (r: OrderRow) => tiyin((num(r.quantity) ?? 0) * (num(r.price) ?? 0));
export const orderTotal = (rows: OrderRow[]) => Number(exactSum(rows.map(rowTotal)));

export function orderProblem(f: OrderForm): string | null {
  if (!f.name.trim()) return tr("Mijoz ismini yozing");
  if (f.phone.replace(/\D/g, "").length !== 9) return tr("Telefon raqamini to'liq yozing");
  if (f.delivery === "delivery" && !f.address.trim()) return tr("Manzilni yozing");
  if (!f.rows.length) return tr("Kamida bitta mahsulot qo'shing");
  for (const r of f.rows) {
    const p = r.product!, q = num(r.quantity);
    if (!q || !(q > 0)) return tr("\"{0}\" miqdorini yozing", p.name);
    if (!p.isScale && !Number.isInteger(q)) return tr("\"{0}\" miqdori butun son bo'lsin", p.name);
    if (num(r.price) === null) return tr("\"{0}\" narxini yozing", p.name);
    const need = f.rows.filter(x => x.product!.id === p.id).reduce((s, x) => s + (num(x.quantity) ?? 0) * (x.byPack ? p.packSize! : 1), 0);
    if (p.stock != null && Number(need.toFixed(7)) > p.stock) return tr("\"{0}\" omborda {1} qolgan", p.name, stockText(p));
  }
  return null;
}
export const orderBody = (f: OrderForm, status: "accepted" | "ready") => ({
  name: f.name.trim(), phone: `+998${f.phone.replace(/\D/g, "")}`, address: f.delivery === "delivery" ? f.address.trim() : null, deliveryType: f.delivery,
  notes: f.notes.trim() || null, status,
  items: f.rows.map(r => ({ productId: r.product!.id, quantity: num(r.quantity), byPack: r.byPack, unitPrice: num(r.price) })),
});
export type ReceiptOrder = Pick<Order, "name" | "phone" | "address" | "deliveryType" | "notes" | "items" | "totalAmount"> & { id?: number; createdAt?: string };
export const draftOrder = (f: OrderForm): ReceiptOrder => ({
  name: f.name.trim(), phone: f.phone ? `+998${f.phone.replace(/\D/g, "")}` : "", address: f.address.trim(), deliveryType: f.delivery, notes: f.notes.trim() || null, totalAmount: orderTotal(f.rows),
  items: f.rows.map(r => ({ name: r.product!.name, quantity: num(r.quantity) ?? 0, unit: rowUnit(r), price: num(r.price) ?? 0, total: rowTotal(r) })),
});
/** Chek qatori: "2 dona × 12 000" */
export const lineText = (i: Order["items"][number]) => `${formatNumber(i.quantity)} ${trv(i.unit)} × ${formatNumber(i.price)}`;

// Savat hisobi: saytdagi kassa (pages/retail/pos.tsx) va serverdagi app/promo.py bilan bir xil bo'lsin
import type { Product } from "./api.ts";
import { exactSum, roundTiyin } from "./money.ts";
import { num } from "./product-form.ts";
import { isCountUnit } from "./stock.ts";
import { tr, trv } from "./i18n.ts";

export type Line = { product: Product; qty: string; byPack: boolean };
export type Promo = { code: string; discountPercent: number; discountAmount: number; minOrder: number };

export const hasPack = (p: Product) => !!p.packUnit && (p.packSize ?? 1) > 1 && !p.isScale;
export const lineUnit = (l: Line) => (l.byPack ? l.product.packUnit! : l.product.unit);
/** Mahsulotning o'z birligidagi miqdori */
export const units = (l: Line) => (num(l.qty) ?? 0) * (l.byPack ? l.product.packSize! : 1);
export function gross(l: Line) {
  const q = num(l.qty) ?? 0;
  return l.byPack && l.product.packPrice ? roundTiyin(q * l.product.packPrice) : roundTiyin(l.product.price * units(l));
}

export function lineError(l: Line): string | null {
  const q = num(l.qty);
  if (!q) return tr("Miqdorni kiriting");
  if ((l.byPack || (!l.product.isScale && isCountUnit(l.product.unit))) && !Number.isInteger(q)) return tr("{0} butun son bo'lishi kerak", trv(lineUnit(l)));
  if (l.product.stock != null && Number(units(l).toFixed(7)) > l.product.stock) return tr("Omborda yetarli emas");
  return null;
}

export function totals(lines: Line[], discountPct: number, promo: Promo | null) {
  const subtotal = roundTiyin(Number(exactSum(lines.map(gross))));
  const before = roundTiyin(Number(exactSum(lines.map(l => roundTiyin(gross(l) * (1 - discountPct / 100))))));
  const applies = !!promo && lines.length > 0 && before >= promo.minOrder;
  const off = applies ? Math.min(before, roundTiyin(roundTiyin(before * promo.discountPercent / 100) + promo.discountAmount)) : 0;
  const total = roundTiyin(before - off);
  return { subtotal, total, discount: roundTiyin(subtotal - total), applies };
}

export type Pay = { mode: "cash" | "card" | "transfer" | "mixed"; cash: string; card: string; transfer: string; name: string; phone: string; customerId: number | null };
export const emptyPay: Pay = { mode: "cash", cash: "", card: "", transfer: "", name: "", phone: "", customerId: null };

export function payment(pay: Pay, total: number) {
  const part = (key: "cash" | "card" | "transfer") => (pay.mode === "mixed" ? num(pay[key]) ?? 0 : pay.mode === key ? total : 0);
  const cash = part("cash"), card = part("card"), transfer = part("transfer");
  const paid = roundTiyin(cash + card + transfer);
  const debt = Math.max(0, roundTiyin(total - paid));
  const over = Math.max(0, roundTiyin(paid - total)); // naqddan qaytim
  const given = pay.mode === "cash" ? num(pay.cash) : null;
  const change = given ? Math.max(0, roundTiyin(given - total)) : over;
  const only = [cash, card, transfer].filter(v => v > 0).length === 1;
  const type = only ? (cash ? "cash" : card ? "card" : "transfer") : "mixed";
  const bad = pay.mode === "mixed" && (["cash", "card", "transfer"] as const).some(k => pay[k].trim() && num(pay[k]) === null);
  const error = bad ? tr("Summani raqam bilan yozing")
    : over > cash ? tr("Karta va o'tkazma summadan oshib ketdi")
    : given !== null && given < total ? tr("Berilgan pul yetmaydi")
    : debt > 0 && !pay.name.trim() ? tr("Qarz uchun mijoz ismini yozing")
    : debt > 0 && pay.phone.replace(/\D/g, "").length !== 9 ? tr("Mijoz telefonini to'liq yozing") : null;
  return { cash, card, transfer, debt, change, type, error };
}

export function saleBody(lines: Line[], discountPct: number, promo: Promo | null, pay: Pay) {
  const t = totals(lines, discountPct, promo), p = payment(pay, t.total);
  return {
    paymentType: p.type, discountAmount: t.discount, promoCode: t.applies ? promo!.code : null,
    cashAmount: p.cash, cardAmount: p.card, transferAmount: p.transfer, debtAmount: p.debt,
    customerId: p.debt > 0 ? pay.customerId : null,
    debtCustomerName: p.debt > 0 ? pay.name.trim() : null,
    debtCustomerPhone: p.debt > 0 ? `+998${pay.phone.replace(/\D/g, "")}` : null,
    items: lines.map(l => ({
      productId: l.product.id, productName: l.product.name, quantity: units(l), unitPrice: gross(l) / units(l), discountPct,
    })),
  };
}

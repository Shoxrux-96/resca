// Ta'minotchi yuk xatini to'ldirish qoidalari: saytdagi waybill-dialog.tsx bilan bir xil bo'lsin
import type { SupplierOrder, Waybill } from "./accept.ts";
import { exactSum, roundTiyin } from "./money.ts";
import { num, UNITS } from "./product-form.ts";
import { isCountUnit } from "./stock.ts";
import { tr, trv } from "./i18n.ts";

export const WITHDRAWN = tr("Ta'minotchi qaytarib oldi"); // server shu sababni yozadi (supplier_portal.py)
export type Shop = {
  venueId: number; name: string; supplierName: string; address: string | null; phone: string | null; type: string | null; logoUrl: string | null;
  area: string | null; telegram: string | null; instagram: string | null; latitude: number | null; longitude: number | null;
};
export type Goods = {
  name: string; unit: string | null; packUnit: string | null; packSize: number; barcode: string | null; inShop: boolean;
  sent: { unit: string | null; unitPrice: number; quantity: number; docDate: string | null }[];
};
export type WaybillRow = { key: number; goods: Goods | null; name: string; unit: string; quantity: string; price: string };
export type DocItem = { name: string | null; unit: string | null; quantity: number; unitPrice: number; total: number };
export type Doc = Omit<Waybill, "number"> & { number: string | null; items: DocItem[]; total: number | string };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const hasPack = (g: Goods) => !!g.packUnit && g.packUnit !== g.unit && g.packSize > 0;
/** Ro'yxat jonli yangilansa ham o'sha mahsulot; nomi bir xil, kodi boshqa ikki mahsulot bo'lishi mumkin. */
export const sameGoods = (a: Goods, b: Goods) => a === b || (same(a.name, b.name) && a.barcode === b.barcode);
const sizeOf = (g: Goods, unit: string | null) => (unit === g.packUnit && hasPack(g) ? g.packSize : 1);
export const emptyRow = (key: number): WaybillRow => ({ key, goods: null, name: "", unit: "", quantity: "", price: "" });
export const isEmpty = (r: WaybillRow) => !r.name.trim() && !r.quantity && !r.price;
export const rowTotal = (r: WaybillRow) => Number(exactSum([[num(r.quantity) ?? 0, num(r.price) ?? 0]]));

/** Birligi va narxi shu ta'minotchining oxirgi yuk xatidan olinadi. */
export function pickGoods(r: WaybillRow, g: Goods): WaybillRow {
  const last = g.sent[0];
  return { ...r, goods: g, name: g.name, unit: last?.unit || (hasPack(g) && g.packUnit) || g.unit || "dona", price: last ? String(last.unitPrice) : "" };
}
export function typeName(r: WaybillRow, name: string, goods: Goods[]): WaybillRow {
  const found = goods.filter(g => same(g.name, name));
  if (found.length === 1) return pickGoods(r, found[0]);
  // Boshqa mahsulotning birligi va narxi yangi nomga o'tib qolmasin
  return { ...r, name: name.trim(), goods: null, unit: "dona", ...(r.goods ? { price: "" } : {}) };
}
export const unitsFor = (g: Goods | null) =>
  [...new Set([g?.unit, g && hasPack(g) ? g.packUnit : null, ...(g?.sent.map(s => s.unit) ?? []), ...UNITS])].filter((u): u is string => !!u)
    .map(u => ({ value: u, label: g && hasPack(g) && u === g.packUnit ? `${trv(u)} (${g.packSize} ${trv(g.unit)})` : trv(u) }));

/** Narxni boshqa birlikka o'tkazadi (blok ↔ dona); birliklar bog'liqligi noma'lum bo'lsa null. */
function convert(price: number, from: string | null, to: string, g: Goods) {
  if (from === to) return price;
  if (![from, to].every(u => u === g.unit || (hasPack(g) && u === g.packUnit))) return null;
  return roundTiyin((price / sizeOf(g, from)) * sizeOf(g, to));
}
export function changeUnit(r: WaybillRow, unit: string): WaybillRow {
  if (!r.goods || unit === r.unit) return { ...r, unit };
  const price = num(r.price), before = r.goods.sent.find(s => s.unit === unit);
  return { ...r, unit, price: String(before?.unitPrice ?? (price ? convert(price, r.unit, unit, r.goods) : null) ?? "") };
}
/** Narx boshqa birlikniki bo'lsa (dona yozilib, blok narxi qo'yilgan) — o'sha birlik, aks holda null. */
export function mixedUnit(r: WaybillRow): string | null {
  const g = r.goods, price = num(r.price) ?? 0;
  if (!g || !hasPack(g) || !(g.packSize > 1) || !(price > 0) || ![g.unit, g.packUnit].includes(r.unit)) return null;
  const sent = g.sent.map(s => convert(s.unitPrice, s.unit, r.unit, g)).find(v => v);
  if (!sent) return null;
  const far = Math.max(2, g.packSize / 2);
  if (r.unit === g.unit) return price / sent >= far ? g.packUnit : null;
  return sent / price >= far ? g.unit : null;
}

export function rowProblem(rows: WaybillRow[], i: number): string | null {
  const r = rows[i], q = num(r.quantity);
  if (isEmpty(r)) return null;
  if (!r.name.trim()) return tr("mahsulotni tanlang");
  const before = rows.findIndex((o, k) => k < i && (r.goods && o.goods ? sameGoods(r.goods, o.goods) : same(r.name, o.name)));
  if (before >= 0) return tr("\"{0}\" {1}-qatorda bor, miqdorini o'sha yerda oshiring", r.name, before + 1);
  if (!q || !(q > 0)) return tr("sonini yozing");
  if (!r.unit.trim()) return tr("birligini tanlang");
  if (isCountUnit(r.unit) && !Number.isInteger(q)) return tr("\"{0}\" butun son bo'lishi kerak", trv(r.unit));
  if (!((num(r.price) ?? 0) > 0)) return tr("narxini yozing");
  return null;
}
export function waybillProblem(rows: WaybillRow[], shop: Shop | null, date: string): string | null {
  if (!shop) return tr("Korxonani tanlang");
  if (!date) return tr("Sanani tanlang");
  const bad = rows.findIndex((_, i) => rowProblem(rows, i));
  if (bad >= 0) return tr("{0}-qator: {1}", bad + 1, rowProblem(rows, bad));
  return rows.every(isEmpty) ? tr("Kamida bitta mahsulot qo'shing") : null;
}
export function waybillBody(rows: WaybillRow[], docDate: string, releasedBy: string) {
  const filled = rows.filter(r => !isEmpty(r)), codes = filled.map(r => r.goods?.barcode ?? null);
  return {
    docDate, releasedBy: releasedBy.trim() || null,
    items: filled.map((r, i) => ({ name: r.name.trim(), unit: r.unit.trim(), quantity: num(r.quantity), unitPrice: num(r.price), barcode: (codes.indexOf(codes[i]) === i && codes[i]) || null })),
  };
}
export const draftDoc = (rows: WaybillRow[], shop: Shop | null, docDate: string, releasedBy: string): Doc => {
  const items = rows.filter(r => !isEmpty(r)).map(r => ({ name: r.name, unit: r.unit, quantity: num(r.quantity) ?? 0, unitPrice: num(r.price) ?? 0, total: rowTotal(r) }));
  return { number: null, docDate, fromName: shop?.supplierName ?? "", toName: shop?.name ?? "", releasedBy, receivedBy: null, items, total: exactSum(items.map(i => i.total)) };
};
export const savedDoc = (o: SupplierOrder): Doc | null => (o.waybill ? { ...o.waybill, items: o.items.map(i => ({ ...i, name: i.productName })), total: o.totalAmount } : null);

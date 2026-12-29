// Yuk xatini qabul qilish qoidalari: saytdagi accept-dialog.tsx bilan bir xil bo'lsin
import type { Product } from "./api.ts";
import { num } from "./product-form.ts";
import { isCountUnit } from "./stock.ts";
import { tr, trv } from "./i18n.ts";

export type OrderItem = { id: number; barcode: string | null; expiryDate: string | null; productId: number | null; productName: string | null; unit: string | null; quantity: number; unitPrice: number; total: number };
export type Waybill = { number: string; docDate: string; fromName: string; toName: string; releasedBy: string | null; receivedBy: string | null };
export type SupplierOrder = {
  id: number; supplierId: number | null; supplierName: string | null; status: string; totalAmount: number; notes: string | null; createdAt: string; receivedAt?: string | null;
  items: OrderItem[]; waybill: Waybill | null; fromSupplier: boolean; cancelReason: string | null;
};
export type Choice = { productId: number | null; price: string; category: string; unitSize: string; unit: string | null };

const same = (a?: string | null, b?: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** Shtrix-kod, shu ta'minotchining oldingi yuk xati yoki aynan bir xil nom bo'yicha topadi. */
function guess(item: OrderItem, order: SupplierOrder, orders: SupplierOrder[], products: Product[]) {
  const byCode = item.barcode && products.find(p => p.barcode === item.barcode);
  if (byCode) return byCode;
  for (const o of orders) {
    if (!o.fromSupplier || o.status !== "received" || o.supplierId !== order.supplierId) continue;
    const before = o.items.find(i => same(i.productName, item.productName));
    const product = before && products.find(p => p.id === before.productId);
    if (product) return product;
  }
  const byName = products.filter(p => same(p.name, item.productName));
  return byName.length === 1 ? byName[0] : undefined;
}

export const pick = (item: OrderItem, p?: Product): Choice => ({ productId: p?.id ?? null, price: p ? String(p.price) : "", category: "", unitSize: "", unit: item.unit });
export const firstChoices = (order: SupplierOrder, orders: SupplierOrder[], products: Product[]): Record<number, Choice> =>
  Object.fromEntries(order.items.map(i => [i.id, pick(i, guess(i, order, orders, products))]));

export function rowsOf(order: SupplierOrder, choices: Record<number, Choice>, products: Product[]) {
  return order.items.map(original => {
    const c = choices[original.id], item = { ...original, unit: c.unit };
    const product = c.productId ? products.find(p => p.id === c.productId) : undefined;
    // 1 hujjat birligida nechta mahsulot birligi bor; birliklar mos kelmasa omborchi yozadi
    const known = !product || !item.unit || item.unit === product.unit ? 1 : item.unit === product.packUnit && product.packSize ? product.packSize : null;
    const size = known ?? num(c.unitSize) ?? 0;
    const cost = size > 0 ? item.unitPrice / size : null;
    const price = num(c.price) ?? 0;
    const packed = !!product?.packUnit && product.packUnit !== product.unit && (product.packSize ?? 1) > 1;
    const units = product && packed && [product.unit, product.packUnit].includes(original.unit ?? "") ? [product.unit, product.packUnit!] : null;
    const mixed = !!units && item.unit === product!.unit && price > 0 && item.unitPrice >= price && item.unitPrice / product!.packSize! < price;
    const error = isCountUnit(item.unit) && !Number.isInteger(item.quantity) ? tr("{0} butun son bo'lishi kerak", trv(item.unit))
      : !(size > 0) ? tr("1 {0} nechta {1} ekanini yozing", trv(item.unit), trv(product?.unit))
      : !product && !c.category ? tr("kategoriyasini tanlang")
      : !(price > 0) ? tr("sotuv narxini yozing") : null;
    return { original, item, c, product, known, size, cost, price, units, mixed, error };
  });
}

export const acceptBody = (rows: ReturnType<typeof rowsOf>) => ({
  items: rows.map(r => ({
    itemId: r.item.id, productId: r.c.productId, price: r.price, category: r.product ? null : r.c.category,
    unitSize: r.known === null ? r.size : null, unit: r.units ? r.item.unit : null,
  })),
});

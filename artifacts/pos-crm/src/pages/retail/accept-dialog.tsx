import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { formatNumber } from "@/lib/money";
import { isCountUnit } from "@/lib/stock";
import { CheckCircle2 } from "lucide-react";
import { CATEGORIES } from "./products";
import type { OrderItem, Product, SupplierOrder } from "./supplier-orders";
import { tr, trv } from "@/lib/i18n";

type Choice = { productId: number | null; price: string; category: string; unitSize: string; /** Ta'minotchi birlikni adashtirgan bo'lsa do'kon tuzatadi */ unit: string | null };

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const toNumber = (v: string) => Number(v.replace(/\s/g, "").replace(",", "."));
const same = (a?: string | null, b?: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
const selectClass = "h-9 w-full rounded-md border border-input bg-input px-2 text-sm text-foreground";

/** Shtrix-kod, shu ta'minotchining oldingi yuk xati yoki aynan bir xil nom bo'yicha do'kondagi mahsulotni topadi. */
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

/** 1 hujjat birligida nechta mahsulot birligi bor; birliklar mos kelmasa null — do'konchi yozadi. */
function knownSize(item: OrderItem, product?: Product) {
  if (!product || !item.unit || item.unit === product.unit) return 1;
  return item.unit === product.packUnit && product.packSize ? product.packSize : null;
}

const packed = (p: Product) => !!p.packUnit && p.packUnit !== p.unit && (p.packSize ?? 1) > 1;

/** Ta'minotchi yuborgan yuk xatini ko'rib chiqish: tasdiqlansa hammasi omborga kiradi. */
export function AcceptDialog({ order, orders, products, onClose, onAccepted }: {
  order: SupplierOrder; orders: SupplierOrder[]; products: Product[];
  onClose: () => void; onAccepted: (o: SupplierOrder) => void;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [choices, setChoices] = useState<Record<number, Choice>>(() => Object.fromEntries(order.items.map(i => {
    const p = guess(i, order, orders, products);
    return [i.id, { productId: p?.id ?? null, price: p ? String(p.price) : "", category: "", unitSize: "", unit: i.unit }];
  })));
  const set = (id: number, patch: Partial<Choice>) => setChoices(c => ({ ...c, [id]: { ...c[id], ...patch } }));

  const rows = order.items.map(original => {
    const c = choices[original.id];
    const item = { ...original, unit: c.unit };
    const product = c.productId ? products.find(p => p.id === c.productId) : undefined;
    const known = knownSize(item, product);
    const size = known ?? toNumber(c.unitSize);
    const cost = size > 0 ? item.unitPrice / size : null;
    const price = toNumber(c.price);
    // Birlik dona yoki qadoq bo'lsa ikkinchisiga almashtirish mumkin
    const units = product && packed(product) && [product.unit, product.packUnit].includes(original.unit ?? "") ? [product.unit, product.packUnit!] : null;
    const mixed = !!units && item.unit === product!.unit && price > 0 && item.unitPrice >= price && item.unitPrice / product!.packSize! < price;
    const error = isCountUnit(item.unit) && !Number.isInteger(item.quantity) ? tr("{0} butun son bo'lishi kerak", trv(item.unit))
      : !(size > 0) ? tr("1 {0} nechta {1} ekanini yozing", trv(item.unit), trv(product?.unit))
      : !product && !c.category ? tr("kategoriyasini tanlang")
      : !(price > 0) ? tr("sotuv narxini yozing") : null;
    return { item, c, product, known, size, cost, price, units, mixed, error };
  });
  const bad = rows.find(r => r.error);
  const fresh = rows.filter(r => !r.product).length;

  const accept = async () => {
    if (bad || saving) return;
    const loss = rows.filter(r => r.cost !== null && r.price < r.cost);
    if (loss.length && !confirm(tr("Sotuv narxi tan narxidan past: {0}. Zarariga sotiladi. Birligi va narxi to'g'rimi, baribir qabul qilinsinmi?", loss.map(r => r.item.productName).join(", ")))) return;
    setSaving(true);
    try {
      const updated = await apiFetch<SupplierOrder>(`/api/retail/supplier-orders/${order.id}/accept`, {
        method: "POST",
        body: JSON.stringify({
          items: rows.map(r => ({
            itemId: r.item.id, productId: r.c.productId, price: r.price,
            category: r.product ? null : r.c.category, unitSize: r.known === null ? r.size : null, unit: r.units ? r.item.unit : null,
          })),
        }),
      });
      toast({ title: tr("Yuk xati qabul qilindi"), description: tr("{0} ta mahsulot omborga kiritildi", rows.length) });
      onAccepted(updated);
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="flex max-h-[94dvh] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0" onInteractOutside={e => e.preventDefault()}>
        <div className="border-b border-border px-4 py-3 pr-12">
          <DialogTitle className="text-base">{tr("Yuk xati № {0} — {1}", order.waybill?.number, order.supplierName)}</DialogTitle>
          <DialogDescription className="mt-1">{tr("Har bir tovar do'kondagi qaysi mahsulot ekanini tekshiring. Kelgan tovarni sanab, keyin qabul qiling.")}</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 sm:p-4">
          {rows.map(({ item, c, product, known, size, cost, price, units, mixed }, i) => (
            <div key={item.id} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-medium">{i + 1}. {item.productName}</span>
                <span className="text-sm">{item.quantity} {trv(item.unit)} × {fmt(item.unitPrice)} = <b>{fmt(item.total)}</b></span>
              </div>
              {(item.barcode || item.expiryDate) && (
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {[item.barcode && tr("Shtrix-kod: {0}", item.barcode), item.expiryDate && tr("Yaroqlilik muddati: {0}", item.expiryDate.split("-").reverse().join("."))].filter(Boolean).join(" · ")}
                </div>
              )}
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="text-xs text-muted-foreground">{tr("Do'kondagi mahsulot")}
                  <select className={selectClass} value={c.productId ?? ""} onChange={e => {
                    const p = products.find(x => x.id === Number(e.target.value));
                    set(item.id, { productId: p?.id ?? null, price: p ? String(p.price) : "", unitSize: "", unit: order.items[i].unit });
                  }}>
                    <option value="">{tr("+ Yangi mahsulot sifatida qo'shish")}</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name} ({trv(p.unit)})</option>)}
                  </select>
                </label>
                {!product && (
                  <label className="text-xs text-muted-foreground">{tr("Kategoriya *")}
                    <select className={selectClass} value={c.category} onChange={e => set(item.id, { category: e.target.value })}>
                      <option value="">{tr("Tanlang")}</option>
                      {CATEGORIES.map(x => <option key={x} value={x}>{trv(x)}</option>)}
                    </select>
                  </label>
                )}
                {units && (
                  <label className="text-xs text-muted-foreground">{tr("Qaysi birlikda kelgan")}
                    <select className={selectClass} value={item.unit ?? ""} onChange={e => set(item.id, { unit: e.target.value })}>
                      {units.map(u => <option key={u} value={u}>{formatNumber(item.quantity)} {trv(u)}{u === product!.packUnit ? ` (1 ${trv(u)} = ${formatNumber(product!.packSize!)} ${trv(product!.unit)})` : ""}</option>)}
                    </select>
                  </label>
                )}
                {known === null && (
                  <label className="text-xs text-muted-foreground">{tr("1 {0} nechta {1}? *", trv(item.unit), trv(product?.unit))}
                    <Input inputMode="decimal" className="h-9" value={c.unitSize} onChange={e => set(item.id, { unitSize: e.target.value.replace(/[^\d.,]/g, "") })} />
                  </label>
                )}
                <label className="text-xs text-muted-foreground">{tr("Sotuv narxi, 1 {0} uchun *", trv(product?.unit ?? item.unit))}
                  <Input inputMode="decimal" className="h-9" value={c.price} onChange={e => set(item.id, { price: e.target.value.replace(/[^\d.,]/g, "") })} />
                </label>
              </div>
              {mixed && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-red-500/10 px-3 py-2 text-xs text-red-500">
                  <span>{tr("1 {0} uchun narx juda baland. Balki {1} {2} kelgandir?", trv(item.unit), formatNumber(item.quantity), trv(product!.packUnit))}</span>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => set(item.id, { unit: product!.packUnit! })}>{tr("Ha, {0}", trv(product!.packUnit))}</Button>
                </div>
              )}
              {product && size > 0 && (
                <div className="mt-1.5 text-xs text-muted-foreground">{tr("Omborga kiradi:")}{" "}<b className="text-foreground">{formatNumber(Number((item.quantity * size).toFixed(7)))} {trv(product.unit)}</b></div>
              )}
              {cost !== null && (
                <div className={`mt-1.5 text-xs ${price > 0 && price <= cost ? "text-red-500" : "text-muted-foreground"}`}>
                  {tr("Tan narxi: 1 {0} — {1} so'm{2}", trv(product?.unit ?? item.unit), fmt(cost), price > 0 && (price > cost ? tr(", foyda {0} so'm", fmt(price - cost)) : tr(". Sotuv narxi tan narxdan yuqori emas!")))}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <div className="text-sm">
            <div className="font-bold">{tr("Jami: {0} so'm", fmt(order.totalAmount))}</div>
            <div className="text-xs text-muted-foreground">
              {bad ? `"${bad.item.productName}": ${bad.error}` : fresh ? tr("{0} ta yangi mahsulot ochiladi. Ortga qaytarib bo'lmaydi.", fresh) : tr("Qoldiq oshadi. Ortga qaytarib bo'lmaydi.")}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>{tr("Orqaga")}</Button>
            <Button onClick={accept} disabled={!!bad || saving}><CheckCircle2 className="mr-1 h-4 w-4" /> {saving ? tr("Kiritilmoqda...") : tr("Omborga qabul qilish")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

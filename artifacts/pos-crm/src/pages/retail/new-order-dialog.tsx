import { useEffect, useState } from "react";
import { PackageCheck, Plus, Save, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { stockText } from "@/lib/stock";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PhoneInput, localPhone, phoneReady } from "@/components/phone-input";
import { Combo } from "./waybill-dialog";
import { Receipt, type Order } from "./order-receipt";
import { tr, trv } from "@/lib/i18n";

type Product = {
  id: number; name: string; price: number; barcode: string | null; unit: string | null; stock: number | null; isScale?: boolean; isAvailable?: boolean;
  packUnit?: string | null; packSize?: number | null; packPrice?: number | null;
};
type Customer = { id: number; name: string; phone: string | null; address: string | null };
type Row = { key: number; product: Product | null; name: string; byPack: boolean; quantity: string; price: string };

let nextKey = 1;
const emptyRow = (): Row => ({ key: nextKey++, product: null, name: "", byPack: false, quantity: "", price: "" });
const toNumber = (v: string) => Number(v.replace(/\s/g, "").replace(",", "."));
const tiyin = (n: number) => Math.floor(Number((n * 100).toFixed(4)) + 0.5) / 100; // serverdagi hisob bilan bir xil
const hasPack = (p: Product) => !!p.packUnit && p.packUnit !== p.unit && (p.packSize ?? 1) > 1 && !p.isScale;
const priceOf = (p: Product, byPack: boolean) => String(byPack ? p.packPrice || tiyin(p.price * p.packSize!) : p.price);
const unitOf = (r: Row) => (r.byPack ? r.product?.packUnit : r.product?.unit) || "dona";
const totalOf = (r: Row) => tiyin((toNumber(r.quantity) || 0) * (toNumber(r.price) || 0));
const isEmpty = (r: Row) => !r.name.trim() && !r.quantity && !r.price;
const field = "h-9 rounded-md border border-input bg-input focus-within:ring-1 focus-within:ring-ring";

/** Telefonda aytilgan buyurtmani admin yoki kassir yozib oladigan oyna. Ochilgandagina chiziladi. */
export function NewOrderDialog({ venueId, shop, onClose, onCreated }: { venueId: number; shop: string; onClose: () => void; onCreated: (o: Order) => void }) {
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [delivery, setDelivery] = useState<"delivery" | "pickup">("delivery");
  const [rows, setRows] = useState<Row[]>(() => [emptyRow()]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fail = (err: Error) => toast({ title: tr("Ro'yxat yuklanmadi"), description: err.message, variant: "destructive" });
    apiFetch<Product[]>(`/api/venues/${venueId}/products`).then(p => setProducts(p.filter(x => x.isAvailable !== false))).catch(fail);
    apiFetch<Customer[]>(`/api/venues/${venueId}/customers`).then(setCustomers).catch(fail);
  }, [venueId]);

  const pickCustomer = (c: Customer) => { setName(c.name); if (c.phone) setPhone(`+998${localPhone(c.phone)}`); if (c.address) setAddress(c.address); };
  // Eski mijoz raqami terilsa, bo'sh turgan ismi va manzili o'zi to'ladi
  const typePhone = (v: string) => {
    setPhone(v);
    const c = phoneReady(v) && customers.find(x => localPhone(x.phone) === localPhone(v));
    if (c) { setName(n => n.trim() ? n : c.name); setAddress(a => a.trim() ? a : c.address ?? ""); }
  };
  const setRow = (key: number, patch: Partial<Row>) => setRows(rs => rs.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const pickProduct = (r: Row, p: Product) => setRow(r.key, { product: p, name: p.name, byPack: false, price: priceOf(p, false), quantity: r.quantity || "1" });

  const filled = rows.filter(r => !isEmpty(r));
  const total = tiyin(filled.reduce((s, r) => s + totalOf(r), 0));
  const rowProblem = (r: Row): string | null => {
    if (!r.name.trim()) return tr("Mahsulot nomini yozing");
    if (!r.product) return tr("\"{0}\" ni ro'yxatdan tanlang", r.name.trim());
    const q = toNumber(r.quantity);
    if (!(q > 0)) return tr("\"{0}\" miqdorini yozing", r.name);
    if (!r.product.isScale && !Number.isInteger(q)) return tr("\"{0}\" miqdori butun son bo'lsin", r.name);
    if (!r.price || !(toNumber(r.price) >= 0)) return tr("\"{0}\" narxini yozing", r.name);
    const need = filled.filter(x => x.product?.id === r.product!.id).reduce((s, x) => s + (toNumber(x.quantity) || 0) * (x.byPack ? r.product!.packSize! : 1), 0);
    if (r.product.stock != null && Number(need.toFixed(7)) > r.product.stock) return tr("\"{0}\" omborda {1} qolgan", r.name, stockText(r.product));
    return null;
  };
  const problem = !name.trim() ? tr("Mijoz ismini yozing")
    : !phoneReady(phone) ? tr("Telefon raqamini yozing")
    : delivery === "delivery" && !address.trim() ? tr("Manzilni yozing")
    : !filled.length ? tr("Kamida bitta mahsulot qo'shing")
    : filled.map(rowProblem).find(Boolean) ?? null;

  const save = async (status: "accepted" | "ready") => {
    if (problem || saving) return;
    setSaving(true);
    try {
      const o = await apiFetch<Order>("/api/retail/customer-orders", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(), phone, address: delivery === "delivery" ? address.trim() : null, deliveryType: delivery, notes: notes.trim() || null, status,
          items: filled.map(r => ({ productId: r.product!.id, quantity: toNumber(r.quantity), byPack: r.byPack, unitPrice: toNumber(r.price) })),
        }),
      });
      toast({ title: status === "ready" ? tr("Buyurtma № {0} tayyor", o.id) : tr("Buyurtma № {0} saqlandi", o.id), description: status === "ready" && delivery === "delivery" ? tr("Kuryerga ko'rinadi") : undefined });
      onCreated(o);
    } catch (err: any) {
      toast({ title: tr("Saqlanmadi"), description: err.message, variant: "destructive" });
      setSaving(false);
    }
  };
  const requestClose = () => {
    if (saving || ((name.trim() || phone || filled.length) && !confirm(tr("Buyurtma saqlanmagan. Baribir yopilsinmi?")))) return;
    onClose();
  };

  const draft = {
    name: name.trim(), phone, address: address.trim(), latitude: null, longitude: null, isNew: false, deliveryType: delivery, notes: notes.trim() || null,
    status: "accepted", source: "phone", courierName: null, totalAmount: total,
    items: filled.map(r => ({ name: r.name, quantity: toNumber(r.quantity) || 0, unit: unitOf(r), price: toNumber(r.price) || 0, total: totalOf(r) })),
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) requestClose(); }}>
      <DialogContent className="flex max-h-[94dvh] w-[calc(100vw-1rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0"
        onInteractOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => { if (document.querySelector("[data-combo-open]")) e.preventDefault(); }}>
        <div className="border-b border-border p-4 pr-12">
          <DialogTitle>{tr("Buyurtma yozish")}</DialogTitle>
          <DialogDescription>{tr("Telefon orqali aytilgan buyurtmani yozib oling.")}</DialogDescription>
        </div>

        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="text-sm font-medium">{tr("Ismi *")}
                <div className={`mt-1 font-normal ${field}`}>
                  <Combo label={tr("Mijoz ismi")} autoFocus value={name} onChange={setName} placeholder={tr("Yozing yoki eski mijozni tanlang")}
                    options={customers.map(c => ({ key: String(c.id), label: c.name, hint: c.phone ?? "", c }))} onPick={o => pickCustomer(o.c)} />
                </div>
              </div>
              <div className="text-sm font-medium">{tr("Telefon raqami *")}<div className="mt-1 font-normal"><PhoneInput value={phone} onChange={typePhone} /></div></div>
            </div>
            <div className="flex flex-wrap gap-2">
              {([["delivery", tr("Yetkazib berish")], ["pickup", tr("O'zi olib ketadi")]] as const).map(([k, label]) => (
                <Button key={k} type="button" size="sm" variant={delivery === k ? "default" : "outline"} aria-pressed={delivery === k} onClick={() => setDelivery(k)}>{label}</Button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {delivery === "delivery" && <label className="block text-sm font-medium">{tr("Manzili *")}<Input className="mt-1 font-normal" maxLength={300} placeholder={tr("Ko'cha, uy, mo'ljal")} value={address} onChange={e => setAddress(e.target.value)} /></label>}
              <label className="block text-sm font-medium">{tr("Izoh")}<Input className="mt-1 font-normal" maxLength={300} placeholder={tr("Ixtiyoriy")} value={notes} onChange={e => setNotes(e.target.value)} /></label>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-medium">{tr("Mahsulotlar *")}</div>
              {rows.map((r, i) => (
                <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] items-end gap-2 rounded-lg border border-border p-2 sm:grid-cols-[minmax(0,1fr)_5rem_5.5rem_7rem_7rem_auto]">
                  <div className="col-span-3 text-xs text-muted-foreground sm:col-span-1">{tr("Nomi")}
                    <div className={`mt-1 text-foreground ${field}`}>
                      <Combo label={tr("{0}-mahsulot nomi", i + 1)} strict notFound={tr("Bunday mahsulot topilmadi")} placeholder={tr("Mahsulotni qidiring")} value={r.name}
                        onChange={v => setRow(r.key, { name: v, ...(r.product && { product: null, price: "", byPack: false }) })}
                        options={products.map(p => ({ key: String(p.id), label: p.name, hint: p.stock == null ? "" : p.stock > 0 ? stockText(p) : tr("tugagan"), find: p.barcode ?? "", p }))} onPick={o => pickProduct(r, o.p)} />
                    </div>
                  </div>
                  <label className="text-xs text-muted-foreground">{tr("Miqdori")}<Input inputMode={r.product?.isScale ? "decimal" : "numeric"} maxLength={9} className="mt-1 text-foreground" value={r.quantity} onChange={e => setRow(r.key, { quantity: e.target.value.replace(/[^\d.,]/g, "") })} /></label>
                  <label className="text-xs text-muted-foreground">{tr("Birligi")}
                    <select className={`mt-1 block w-full px-2 text-sm text-foreground ${field}`} disabled={!r.product || !hasPack(r.product)} value={r.byPack ? "pack" : "unit"}
                      onChange={e => { const byPack = e.target.value === "pack"; setRow(r.key, { byPack, price: priceOf(r.product!, byPack) }); }}>
                      <option value="unit">{trv(r.product?.unit || "dona")}</option>
                      {r.product && hasPack(r.product) && <option value="pack">{trv(r.product.packUnit)}</option>}
                    </select>
                  </label>
                  <label className="text-xs text-muted-foreground">{tr("Narxi")}<Input inputMode="decimal" maxLength={13} className="mt-1 text-foreground" value={r.price} onChange={e => setRow(r.key, { price: e.target.value.replace(/[^\d.,]/g, "") })} /></label>
                  <div className="col-span-2 text-xs text-muted-foreground sm:col-span-1">{tr("Summasi")}<div className="mt-1 flex h-9 items-center whitespace-nowrap text-sm font-bold text-foreground">{formatMoney(totalOf(r))}</div></div>
                  <Button type="button" size="icon" variant="ghost" className="h-9 w-9 justify-self-end text-red-500" aria-label={tr("{0}-mahsulotni olib tashlash", i + 1)}
                    onClick={() => setRows(rs => { const left = rs.filter(x => x.key !== r.key); return left.length ? left : [emptyRow()]; })}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={() => setRows(rs => [...rs, emptyRow()])}><Plus className="mr-1 h-4 w-4" />{" "}{tr("Mahsulot qo'shish")}</Button>
            </div>
          </div>

          <aside className="min-w-0">
            <div className="mb-1 text-sm font-medium">{tr("Buyurtma cheki")}</div>
            <div className="overflow-hidden rounded-lg border border-border lg:sticky lg:top-0"><Receipt order={draft} shop={shop} /></div>
          </aside>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4">
          <div className="min-w-0"><div className="font-bold">{tr("Jami: {0}", formatMoney(total))}</div>{problem && <p role="status" className="text-sm text-muted-foreground">{problem}</p>}</div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!!problem || saving} onClick={() => save("accepted")}><Save className="mr-1 h-4 w-4" />{" "}{tr("Saqlash")}</Button>
            <Button disabled={!!problem || saving} onClick={() => save("ready")}><PackageCheck className="mr-1 h-4 w-4" />{" "}{tr("Tayyor qilib saqlash")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

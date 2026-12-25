import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "wouter";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CheckCircle2, LocateFixed, MapPin, Minus, Phone, Plus, Search, ShoppingCart, Store, Trash2 } from "lucide-react";
import { formatMoney, formatNumber } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PhoneInput, phoneReady } from "@/components/phone-input";

type Product = {
  id: number; name: string; category: string; imageUrl: string | null; price: number; unit: string; isScale: boolean; inStock: boolean;
  packUnit: string | null; packSize: number | null; packPrice: number | null;
};
type Shop = { id: number; name: string; logoUrl: string | null; address: string | null; phone: string | null; products: Product[] };
type Line = { id: number; byPack: boolean; quantity: string };
type Customer = { name: string; phone: string; address: string };

const load = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") ?? fallback; } catch { return fallback; } };
const save = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* xotira yopiq bo'lsa ham buyurtma berish mumkin */ } };
const toNumber = (v: string) => Number(v.replace(",", "."));
const priceOf = (p: Product, byPack: boolean) => (byPack ? p.packPrice! : p.price);
// Serverdagi hisob bilan bir xil: har bir qator tiyingacha yaxlitlanadi
const lineTotal = (p: Product, l: Line) => Math.floor(Number(((toNumber(l.quantity) || 0) * priceOf(p, l.byPack) * 100).toFixed(4)) + 0.5) / 100;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail : res.status === 422 ? "Ma'lumotlarni tekshiring" : "Server javob bermadi. Birozdan keyin urinib ko'ring");
  return body;
}

/** Xaritada joyni bosib belgilash. */
function LocationMap({ value, onChange }: { value: [number, number] | null; onChange: (v: [number, number]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const mark = useRef<L.CircleMarker | null>(null);
  const pick = useRef(onChange);
  pick.current = onChange;
  useEffect(() => {
    const m = L.map(box.current!, { zoomAnimation: false }).setView(value ?? [41.311081, 69.240562], value ? 16 : 11);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap", maxZoom: 19 }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => pick.current([e.latlng.lat, e.latlng.wrap().lng]));
    map.current = m;
    const t = setTimeout(() => m.invalidateSize(), 250); // oyna ochilish animatsiyasidan keyin
    return () => { clearTimeout(t); m.remove(); map.current = mark.current = null; };
  }, []);
  useEffect(() => {
    if (!map.current || !value) return;
    if (mark.current) mark.current.setLatLng(value);
    else mark.current = L.circleMarker(value, { radius: 10, color: "#fff", weight: 3, fillColor: "#c2410c", fillOpacity: 1 }).addTo(map.current);
    map.current.setView(value, Math.max(map.current.getZoom(), 15), { animate: false });
  }, [value]);
  return <div ref={box} role="application" aria-label="Lokatsiyani belgilash xaritasi" className="z-0 h-56 w-full rounded-lg border border-border" />;
}

/** Do'kon mijozi kirmasdan buyurtma beradigan ochiq sahifa: /shop/<do'kon>. */
export default function ShopOrder() {
  const { shopId } = useParams<{ shopId: string }>();
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<Line[]>(() => load(`shop_cart_${shopId}`, []));
  const [customer, setCustomer] = useState<Customer>(() => load("shop_customer", { name: "", phone: "", address: "" }));
  const [delivery, setDelivery] = useState<"delivery" | "pickup">("delivery");
  const [point, setPoint] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [done, setDone] = useState<{ id: number; totalAmount: number } | null>(null);

  const refresh = () => api<Shop>(`/api/public/shops/${encodeURIComponent(shopId ?? "")}`).then(s => {
    setShop(s);
    // Avvalgi safardan qolgan savatda endi yo'q mahsulot yoki qadoq bo'lmasin
    setCart(c => c.filter(l => { const p = s.products.find(x => x.id === l.id); return p?.inStock && (!l.byPack || p.packUnit); }));
  });
  useEffect(() => { refresh().catch((e: Error) => setError(e.message)); }, [shopId]);
  useEffect(() => { if (shop) { save(`shop_cart_${shopId}`, cart); document.title = `${shop.name} — buyurtma berish`; } }, [cart, shop]);

  const categories = useMemo(() => [...new Set((shop?.products ?? []).map(p => p.category))], [shop]);
  const products = (shop?.products ?? []).filter(p => (!category || p.category === category) && p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const lines = cart.flatMap(l => { const p = shop?.products.find(x => x.id === l.id); return p ? [{ l, p }] : []; });
  const total = lines.reduce((s, { l, p }) => s + lineTotal(p, l), 0);

  const setLine = (id: number, patch: Partial<Line>) => setCart(c => c.map(l => (l.id === id ? { ...l, ...patch } : l)));
  const step = (l: Line, by: number) => {
    const next = Number(((toNumber(l.quantity) || 0) + by).toFixed(3));
    if (next <= 0) setCart(c => c.filter(x => x.id !== l.id));
    else setLine(l.id, { quantity: String(next) });
  };
  const locate = () => {
    if (!navigator.geolocation) return setLocationError("Qurilma lokatsiyani bermadi. Xaritadan belgilang");
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      p => { setPoint([p.coords.latitude, p.coords.longitude]); setLocating(false); },
      () => { setLocating(false); setLocationError("Lokatsiya aniqlanmadi. Ruxsat bering yoki xaritadan belgilang"); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const badLine = lines.find(({ l }) => !(toNumber(l.quantity) > 0));
  const problem = badLine ? `"${badLine.p.name}" miqdorini yozing`
    : !customer.name.trim() ? "Ismingizni yozing"
    : !phoneReady(customer.phone) ? "Telefon raqamingizni yozing"
    : delivery === "delivery" && !customer.address.trim() && !point ? "Manzilni yozing yoki lokatsiyani belgilang" : null;

  const submit = async () => {
    if (problem || sending || !lines.length) return;
    setSending(true);
    setSendError("");
    try {
      const result = await api<{ id: number; totalAmount: number }>(`/api/public/shops/${shop!.id}/orders`, {
        method: "POST",
        body: JSON.stringify({
          name: customer.name.trim(), phone: customer.phone, address: customer.address.trim() || null, deliveryType: delivery, notes: notes.trim() || null,
          latitude: delivery === "delivery" ? point?.[0] ?? null : null, longitude: delivery === "delivery" ? point?.[1] ?? null : null,
          items: lines.map(({ l }) => ({ productId: l.id, quantity: toNumber(l.quantity), byPack: l.byPack })),
        }),
      });
      save("shop_customer", customer);
      setDone(result);
      setCart([]);
      setNotes("");
      setOpen(false);
    } catch (e) {
      setSendError(e instanceof TypeError ? "Internet aloqasi yo'q. Qayta urinib ko'ring" : (e as Error).message);
      refresh().catch(() => {}); // narx yoki qoldiq o'zgargan bo'lishi mumkin
    } finally {
      setSending(false);
    }
  };

  const page = "min-h-dvh bg-background text-foreground";
  if (error) return <div className={`${page} flex items-center justify-center p-6 text-center`}><div><Store className="mx-auto mb-3 h-10 w-10 opacity-40" /><h1 className="text-lg font-semibold">{error}</h1></div></div>;
  if (!shop) return <div className={`${page} flex items-center justify-center text-muted-foreground`}>Yuklanmoqda...</div>;
  if (done) return (
    <div className={`${page} flex items-center justify-center p-6 text-center`}>
      <div className="max-w-sm space-y-3">
        <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
        <h1 className="text-xl font-bold">Buyurtmangiz yuborildi</h1>
        <p>Buyurtma № {done.id}, jami {formatMoney(done.totalAmount)}</p>
        <p className="text-sm text-muted-foreground">Do'kon buyurtmani ko'rib chiqadi. Savolingiz bo'lsa, qo'ng'iroq qiling{shop.phone ? `: ${shop.phone}` : ""}.</p>
        <Button onClick={() => { setDone(null); refresh().catch(() => {}); }}>Yana buyurtma berish</Button>
      </div>
    </div>
  );

  const chip = (active: boolean) => `shrink-0 rounded-full border px-3 py-1.5 text-sm ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`;
  const quantity = (p: Product, l: Line) => (
    <div className="flex items-center gap-1">
      <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" aria-label={`${p.name}: kamaytirish`} onClick={() => step(l, p.isScale ? -0.5 : -1)}><Minus className="h-4 w-4" /></Button>
      <Input aria-label={`${p.name} miqdori`} inputMode={p.isScale ? "decimal" : "numeric"} value={l.quantity} maxLength={7} className="h-9 min-w-0 px-1 text-center"
        onChange={e => setLine(p.id, { quantity: e.target.value.replace(p.isScale ? /[^\d.,]/g : /\D/g, "") })} />
      <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" aria-label={`${p.name}: ko'paytirish`} onClick={() => step(l, p.isScale ? 0.5 : 1)}><Plus className="h-4 w-4" /></Button>
    </div>
  );

  return (
    <div className={`${page} pb-24`}>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl items-center gap-3 p-4">
          {shop.logoUrl ? <img src={shop.logoUrl} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Store className="h-6 w-6" /></div>}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold">{shop.name}</h1>
            <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              {shop.address && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {shop.address}</span>}
              {shop.phone && <a href={`tel:${shop.phone}`} className="flex items-center gap-1 hover:text-primary"><Phone className="h-3 w-3" /> {shop.phone}</a>}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Mahsulot qidirish" placeholder="Mahsulot qidirish..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
        {categories.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button type="button" className={chip(!category)} onClick={() => setCategory("")}>Barchasi</button>
            {categories.map(c => <button key={c} type="button" className={chip(category === c)} onClick={() => setCategory(c)}>{c}</button>)}
          </div>
        )}
        {!products.length && <p className="py-10 text-center text-muted-foreground">Mahsulot topilmadi</p>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {products.map(p => {
            const l = cart.find(x => x.id === p.id);
            return (
              <article key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
                {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" /> : <div className="flex aspect-[4/3] items-center justify-center bg-muted text-muted-foreground"><ShoppingCart className="h-8 w-8 opacity-30" /></div>}
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <h2 className="break-words text-sm font-medium leading-snug">{p.name}</h2>
                  <div className="mt-auto text-sm">
                    <div className="font-bold">{formatMoney(p.price)} <span className="text-xs font-normal text-muted-foreground">/ {p.unit}</span></div>
                    {p.packUnit && <div className="text-xs text-muted-foreground">1 {p.packUnit} ({formatNumber(p.packSize!)} {p.unit}): {formatMoney(p.packPrice!)}</div>}
                  </div>
                  {!p.inStock ? <div className="py-2 text-center text-sm text-muted-foreground">Hozir yo'q</div>
                    : !l ? <Button size="sm" className="h-9" onClick={() => setCart(c => [...c, { id: p.id, byPack: false, quantity: "1" }])}><Plus className="mr-1 h-4 w-4" /> Savatga</Button>
                    : <>
                      {p.packUnit && (
                        <div className="grid grid-cols-2 gap-1">
                          {[false, true].map(b => <Button key={String(b)} size="sm" variant={l.byPack === b ? "default" : "outline"} aria-pressed={l.byPack === b} onClick={() => setLine(p.id, { byPack: b })}>{b ? p.packUnit : p.unit}</Button>)}
                        </div>
                      )}
                      {quantity(p, l)}
                    </>}
                </div>
              </article>
            );
          })}
        </div>
      </main>

      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card p-3">
          <div className="mx-auto max-w-5xl">
            <Button className="h-12 w-full justify-between text-base" onClick={() => { setSendError(""); setOpen(true); }}>
              <span className="flex items-center gap-2"><ShoppingCart className="h-5 w-5" /> Savat ({lines.length})</span><span>{formatMoney(Number(total.toFixed(2)))}</span>
            </Button>
          </div>
        </div>
      )}

      <Dialog open={open && lines.length > 0} onOpenChange={o => { if (!sending) setOpen(o); }}>
        <DialogContent className="flex max-h-[94dvh] w-[calc(100vw-1rem)] max-w-lg flex-col gap-0 overflow-hidden p-0">
          <div className="border-b border-border p-4 pr-12"><DialogTitle>Buyurtma berish</DialogTitle><DialogDescription>Mahsulotlarni tekshiring va ma'lumotlaringizni yozing.</DialogDescription></div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <ul className="divide-y divide-border">
              {lines.map(({ l, p }) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1 text-sm"><div className="break-words font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{formatNumber(toNumber(l.quantity) || 0)} {l.byPack ? p.packUnit : p.unit} × {formatNumber(priceOf(p, l.byPack))} = <b className="text-foreground">{formatMoney(lineTotal(p, l))}</b></div></div>
                  <div className="w-32 shrink-0">{quantity(p, l)}</div>
                  <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0 text-red-500" aria-label={`${p.name}: olib tashlash`} onClick={() => setCart(c => c.filter(x => x.id !== p.id))}><Trash2 className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
            <label className="block text-sm font-medium">Ismingiz *<Input className="mt-1" autoComplete="name" maxLength={100} value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} /></label>
            <div className="text-sm font-medium">Telefon raqamingiz *<div className="mt-1 font-normal"><PhoneInput value={customer.phone} onChange={phone => setCustomer(c => ({ ...c, phone }))} /></div></div>
            <div className="grid grid-cols-2 gap-2">
              {([["delivery", "Yetkazib berish"], ["pickup", "O'zim olib ketaman"]] as const).map(([k, label]) => <Button key={k} type="button" variant={delivery === k ? "default" : "outline"} aria-pressed={delivery === k} onClick={() => setDelivery(k)}>{label}</Button>)}
            </div>
            {delivery === "delivery" && <>
              <label className="block text-sm font-medium">Manzil<Input className="mt-1" autoComplete="street-address" maxLength={300} placeholder="Ko'cha, uy, xonadon, mo'ljal" value={customer.address} onChange={e => setCustomer({ ...customer, address: e.target.value })} /></label>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">Lokatsiya {point ? <span className="font-normal text-emerald-600">belgilandi</span> : <span className="font-normal text-muted-foreground">(xaritani bosing)</span>}</span>
                  <Button type="button" size="sm" variant="outline" disabled={locating} onClick={locate}><LocateFixed className="mr-1 h-4 w-4" /> {locating ? "Aniqlanmoqda..." : "Turgan joyim"}</Button>
                </div>
                {locationError && <p className="text-xs text-red-500">{locationError}</p>}
                <LocationMap value={point} onChange={setPoint} />
              </div>
            </>}
            <label className="block text-sm font-medium">Izoh<Input className="mt-1" maxLength={300} placeholder="Ixtiyoriy" value={notes} onChange={e => setNotes(e.target.value)} /></label>
          </div>
          <div className="space-y-2 border-t border-border p-4">
            <div className="flex justify-between font-bold"><span>Jami</span><span>{formatMoney(Number(total.toFixed(2)))}</span></div>
            {(sendError || problem) && <p role="status" className={`text-sm ${sendError ? "text-red-500" : "text-muted-foreground"}`}>{sendError || problem}</p>}
            <Button className="h-11 w-full" disabled={!!problem || sending} onClick={submit}>{sending ? "Yuborilmoqda..." : "Buyurtma berish"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

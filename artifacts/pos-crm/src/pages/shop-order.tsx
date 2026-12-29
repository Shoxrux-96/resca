import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "wouter";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CheckCircle2, ClipboardList, LocateFixed, MapPin, Minus, Phone, Plus, Search, ShoppingCart, Store, Trash2 } from "lucide-react";
import { formatMoney, formatNumber } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { categoryEmoji, ProductPhoto } from "@/components/product-photo";
import { PhoneInput, phoneReady } from "@/components/phone-input";
import { tr, trv } from "@/lib/i18n";
import { LanguageSelect } from "@/components/language-select";

type Product = {
  id: number; name: string; category: string; description: string | null; imageUrl: string | null; price: number; unit: string; isScale: boolean; inStock: boolean;
  packUnit: string | null; packSize: number | null; packPrice: number | null;
};
type Shop = { id: number; name: string; /** Kafe: mahsulot o'rnida taom */ cafe: boolean; logoUrl: string | null; address: string | null; phone: string | null; products: Product[] };
type Line = { id: number; byPack: boolean; quantity: string };
type Customer = { name: string; phone: string; address: string };
type MyOrder = { id: number; status: string; totalAmount: number; createdAt: string; items: { name: string; quantity: number; unit: string; total: number }[] };
type Visitor = { name: string; phone: string | null; address: string | null; orders: MyOrder[] };

const STATUS: Record<string, string> = {
  new: tr("Kutilmoqda"), accepted: tr("Qabul qilindi"), preparing: tr("Tayyorlanmoqda"), ready: tr("Tayyor"), delivering: tr("Yo'lda"), delivered: tr("Topshirildi"), cancelled: tr("Bekor qilindi"),
};

const load = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") ?? fallback; } catch { return fallback; } };
const save = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* xotira yopiq bo'lsa ham buyurtma berish mumkin */ } };
const toNumber = (v: string) => Number(v.replace(",", "."));
const priceOf = (p: Product, byPack: boolean) => (byPack ? p.packPrice! : p.price);
// Serverdagi hisob bilan bir xil: har bir qator tiyingacha yaxlitlanadi
const lineTotal = (p: Product, l: Line) => Math.floor(Number(((toNumber(l.quantity) || 0) * priceOf(p, l.byPack) * 100).toFixed(4)) + 0.5) / 100;

// Telegram sahifani shu belgi bilan ochadi; oddiy brauzerda uning skripti yuklanmaydi
const inTelegram = location.hash.includes("tgWebAppData=");
declare global { interface Window { Telegram?: { WebApp?: any } } }
let telegram: any = null;
let signature = ""; // mijozning Telegram imzosi, uni server tekshiradi
const telegramReady = () => new Promise<any>(resolve => {
  if (window.Telegram?.WebApp) return resolve(window.Telegram.WebApp);
  const script = document.createElement("script");
  script.src = "https://telegram.org/js/telegram-web-app.js";
  script.onload = () => resolve(window.Telegram?.WebApp ?? null);
  script.onerror = () => resolve(null);
  document.head.appendChild(script);
});

// Telegram ilovasida tugma bosilgani qo'lda seziladi; brauzerda hech narsa qilmaydi
const buzz = (kind: "tap" | "done" = "tap") => { try { kind === "tap" ? telegram?.HapticFeedback?.impactOccurred("light") : telegram?.HapticFeedback?.notificationOccurred("success"); } catch { /* eski Telegram */ } };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { ...(init?.body && { "Content-Type": "application/json" }), ...(signature && { "X-Telegram-Init-Data": signature }) } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail : res.status === 422 ? tr("Ma'lumotlarni tekshiring") : tr("Server javob bermadi. Birozdan keyin urinib ko'ring"));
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
    else mark.current = L.circleMarker(value, { radius: 10, color: "#fff", weight: 3, fillColor: "#ff0000", fillOpacity: 1 }).addTo(map.current);
    map.current.setView(value, Math.max(map.current.getZoom(), 15), { animate: false });
  }, [value]);
  return <div ref={box} role="application" aria-label={tr("Lokatsiyani belgilash xaritasi")} className="z-0 h-56 w-full rounded-lg border border-border" />;
}

/** Do'kon yoki kafe mijozi kirmasdan buyurtma beradigan ochiq sahifa: /shop/<korxona>. */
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

  const [orders, setOrders] = useState<MyOrder[] | null>(null); // faqat botdan kirganda
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null); // kattalashtirib ochilgan mahsulot

  const loadMe = () => api<Visitor>(`/api/public/shops/${encodeURIComponent(shopId ?? "")}/me`).then(me => { setOrders(me.orders); return me; });
  useEffect(() => {
    if (!inTelegram) return;
    telegramReady().then(tg => {
      if (!tg?.initData) return;
      signature = tg.initData;
      telegram = tg;
      tg.ready();
      tg.expand();
      // Sahifa Telegramning kunduzgi yoki tungi ko'rinishiga moslashadi
      const paint = () => {
        document.documentElement.classList.toggle("dark", tg.colorScheme === "dark");
        if (tg.isVersionAtLeast?.("6.1")) { tg.setHeaderColor("secondary_bg_color"); }
      };
      paint();
      tg.onEvent("themeChanged", paint);
      return loadMe().then(me => setCustomer(c => ({ name: c.name || me.name, phone: phoneReady(c.phone) ? c.phone : me.phone ?? c.phone, address: c.address || (me.address ?? "") })));
    }).catch(() => {}); // tanilmasa ham buyurtma berish mumkin
  }, [shopId]);

  const refresh = () => api<Shop>(`/api/public/shops/${encodeURIComponent(shopId ?? "")}`).then(s => {
    setShop(s);
    // Avvalgi safardan qolgan savatda endi yo'q mahsulot yoki qadoq bo'lmasin
    setCart(c => c.filter(l => { const p = s.products.find(x => x.id === l.id); return p?.inStock && (!l.byPack || p.packUnit); }));
  });
  useEffect(() => { refresh().catch((e: Error) => setError(e.message)); }, [shopId]);
  useEffect(() => { if (shop) { save(`shop_cart_${shopId}`, cart); document.title = tr("{0} — buyurtma berish", shop.name); } }, [cart, shop]);

  // Telegramning "orqaga" tugmasi ochiq oynani yopadi, sahifaning o'zini emas
  const layer = open || ordersOpen || viewId !== null;
  useEffect(() => {
    const button = telegram?.isVersionAtLeast?.("6.1") && telegram.BackButton;
    if (!button || !layer) return;
    const close = () => { if (!sending) { setOpen(false); setOrdersOpen(false); setViewId(null); } };
    button.onClick(close);
    button.show();
    return () => { button.offClick(close); button.hide(); };
  }, [layer, sending]);
  useEffect(() => {
    if (telegram?.isVersionAtLeast?.("6.2")) cart.length ? telegram.enableClosingConfirmation() : telegram.disableClosingConfirmation();
  }, [cart.length > 0]);

  const categories = useMemo(() => [...new Set((shop?.products ?? []).map(p => p.category))], [shop]);
  const products = (shop?.products ?? []).filter(p => (!category || p.category === category) && p.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => Number(b.inStock) - Number(a.inStock)); // tugaganlari oxirida
  const lines = cart.flatMap(l => { const p = shop?.products.find(x => x.id === l.id); return p ? [{ l, p }] : []; });
  const total = lines.reduce((s, { l, p }) => s + lineTotal(p, l), 0);

  const setLine = (id: number, patch: Partial<Line>) => setCart(c => c.map(l => (l.id === id ? { ...l, ...patch } : l)));
  const add = (p: Product) => { buzz(); setCart(c => (c.some(x => x.id === p.id) ? c : [...c, { id: p.id, byPack: false, quantity: "1" }])); };
  const step = (l: Line, by: number) => {
    buzz();
    const next = Number(((toNumber(l.quantity) || 0) + by).toFixed(3));
    if (next <= 0) setCart(c => c.filter(x => x.id !== l.id));
    else setLine(l.id, { quantity: String(next) });
  };
  const locate = () => {
    if (!navigator.geolocation) return setLocationError(tr("Qurilma lokatsiyani bermadi. Xaritadan belgilang"));
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      p => { setPoint([p.coords.latitude, p.coords.longitude]); setLocating(false); },
      () => { setLocating(false); setLocationError(tr("Lokatsiya aniqlanmadi. Ruxsat bering yoki xaritadan belgilang")); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const badLine = lines.find(({ l }) => !(toNumber(l.quantity) > 0));
  const problem = badLine ? tr("\"{0}\" miqdorini yozing", badLine.p.name)
    : !customer.name.trim() ? tr("Ismingizni yozing")
    : !phoneReady(customer.phone) ? tr("Telefon raqamingizni yozing")
    : delivery === "delivery" && !customer.address.trim() && !point ? tr("Manzilni yozing yoki lokatsiyani belgilang") : null;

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
      buzz("done");
      if (signature) loadMe().catch(() => {});
      setCart([]);
      setNotes("");
      setOpen(false);
    } catch (e) {
      setSendError(e instanceof TypeError ? tr("Internet aloqasi yo'q. Qayta urinib ko'ring") : (e as Error).message);
      refresh().catch(() => {}); // narx yoki qoldiq o'zgargan bo'lishi mumkin
    } finally {
      setSending(false);
    }
  };

  const page = "min-h-dvh bg-background text-foreground";
  if (error) return <div className={`${page} flex items-center justify-center p-6 text-center`}><div><Store className="mx-auto mb-3 h-10 w-10 opacity-40" /><h1 className="text-lg font-semibold">{error}</h1></div></div>;
  if (!shop) return <div className={`${page} flex items-center justify-center text-muted-foreground`}>{tr("Yuklanmoqda...")}</div>;
  if (done) return (
    <div className={`${page} flex items-center justify-center p-6 text-center`}>
      <div className="max-w-sm space-y-3">
        <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
        <h1 className="text-xl font-bold">{tr("Buyurtmangiz yuborildi")}</h1>
        <p>{tr("Buyurtma № {0}, jami {1}", done.id, formatMoney(done.totalAmount))}</p>
        <p className="text-sm text-muted-foreground">{tr("{0} buyurtmani ko'rib chiqadi{1}. Savolingiz bo'lsa, qo'ng'iroq qiling{2}.", shop.cafe ? tr("Kafe") : tr("Do'kon"), orders ? tr(", holati haqida shu botga xabar keladi") : "", shop.phone ? `: ${shop.phone}` : "")}</p>
        <Button onClick={() => { setDone(null); refresh().catch(() => {}); }}>{tr("Yana buyurtma berish")}</Button>
      </div>
    </div>
  );

  const thing = shop.cafe ? tr("Taom") : tr("Mahsulot");
  // Taomda birlik ko'rsatilmaydi: "45 000 so'm / dona" ortiqcha
  const per = (unit: string) => (shop.cafe && unit === "dona" ? "" : `/ ${trv(unit)}`);
  const chip = (active: boolean) => `shrink-0 rounded-full border px-3 py-1.5 text-sm ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`;
  const quantity = (p: Product, l: Line) => (
    <div className="flex items-center gap-1">
      <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" aria-label={tr("{0}: kamaytirish", p.name)} onClick={() => step(l, p.isScale ? -0.5 : -1)}><Minus className="h-4 w-4" /></Button>
      <Input aria-label={tr("{0} miqdori", p.name)} inputMode={p.isScale ? "decimal" : "numeric"} value={l.quantity} maxLength={7} className="h-9 min-w-0 px-1 text-center"
        onChange={e => setLine(p.id, { quantity: e.target.value.replace(p.isScale ? /[^\d.,]/g : /\D/g, "") })} />
      <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" aria-label={tr("{0}: ko'paytirish", p.name)} onClick={() => step(l, p.isScale ? 0.5 : 1)}><Plus className="h-4 w-4" /></Button>
    </div>
  );

  const buy = (p: Product) => {
    const l = cart.find(x => x.id === p.id);
    if (!p.inStock) return null;
    if (!l) return <Button size="sm" className="h-9 w-full rounded-xl" onClick={() => add(p)}><Plus className="mr-1 h-4 w-4" />{" "}{tr("Savatga")}</Button>;
    return <>
      {p.packUnit && (
        <div className="grid grid-cols-2 gap-1">
          {[false, true].map(b => <Button key={String(b)} size="sm" variant={l.byPack === b ? "default" : "outline"} aria-pressed={l.byPack === b} onClick={() => setLine(p.id, { byPack: b })}>{trv(b ? p.packUnit : p.unit)}</Button>)}
        </div>
      )}
      {quantity(p, l)}
    </>;
  };
  const view = shop.products.find(p => p.id === viewId), viewLine = view && cart.find(x => x.id === view.id);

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
          <LanguageSelect className="ml-auto shrink-0" />
          {orders && <Button size="sm" variant="outline" className="shrink-0" onClick={() => { setOrdersOpen(true); loadMe().catch(() => {}); }}><ClipboardList className="mr-1 h-4 w-4" />{" "}{tr("Buyurtmalarim")}</Button>}
        </div>
      </header>

      <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
       <div className="mx-auto max-w-5xl space-y-3 px-4 py-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label={tr("{0} qidirish", thing)} placeholder={tr("{0} qidirish...", thing)} value={search} onChange={e => setSearch(e.target.value)} className="rounded-xl bg-card pl-10" />
        </div>
        {categories.length > 1 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button type="button" className={chip(!category)} onClick={() => setCategory("")}>{tr("Barchasi")}</button>
            {categories.map(c => <button key={c} type="button" className={chip(category === c)} onClick={() => setCategory(c)}><span aria-hidden>{categoryEmoji(c, shop.cafe)}</span> {trv(c)}</button>)}
          </div>
        )}
       </div>
      </div>

      <main className="mx-auto max-w-5xl p-4">
        {!products.length && <p className="py-10 text-center text-muted-foreground">{tr("{0} topilmadi", thing)}</p>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {products.map(p => (
            <article key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              <button type="button" aria-label={tr("{0}: batafsil", p.name)} onClick={() => setViewId(p.id)} className="relative block aspect-square w-full overflow-hidden">
                <div className={`h-full w-full ${p.inStock ? "" : "opacity-40 grayscale"}`}><ProductPhoto url={p.imageUrl} category={p.category} cafe={shop.cafe} /></div>
                {!p.inStock && <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-xs font-medium text-white">{tr("Hozir yo'q")}</span>}
              </button>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="font-bold leading-tight">{formatMoney(p.price)} <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">{per(p.unit)}</span></div>
                <h2 className="line-clamp-2 break-words text-sm leading-snug">{p.name}</h2>
                <div className="mt-auto space-y-2">
                  {p.packUnit && <div className="text-xs text-muted-foreground">1 {trv(p.packUnit)} ({formatNumber(p.packSize!)} {trv(p.unit)}): {formatMoney(p.packPrice!)}</div>}
                  {buy(p)}
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>

      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card p-3">
          <div className="mx-auto max-w-5xl">
            <Button className="h-12 w-full justify-between rounded-xl text-base shadow-lg" onClick={() => { setSendError(""); setOpen(true); }}>
              <span className="flex items-center gap-2"><ShoppingCart className="h-5 w-5" />{" "}{tr("Savat ({0})", lines.length)}</span><span>{formatMoney(Number(total.toFixed(2)))}</span>
            </Button>
          </div>
        </div>
      )}

      <Dialog open={!!view} onOpenChange={o => { if (!o) setViewId(null); }}>
        {view && (
          <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-md flex-col gap-0 overflow-hidden rounded-2xl p-0 [&>button:last-child]:rounded-full [&>button:last-child]:bg-black/50 [&>button:last-child]:p-2 [&>button:last-child]:text-white [&>button:last-child]:opacity-100">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="h-[min(100vw,45dvh)] w-full"><ProductPhoto url={view.imageUrl} category={view.category} cafe={shop.cafe} alt={view.name} fit="contain" /></div>
              <div className="space-y-2 p-4">
                <div className="text-xs text-muted-foreground">{categoryEmoji(view.category, shop.cafe)} {trv(view.category)}</div>
                <DialogTitle className="break-words leading-snug">{view.name}</DialogTitle>
                <div className="text-xl font-bold text-primary">{formatMoney(view.price)} <span className="text-sm font-normal text-muted-foreground">{per(view.unit)}</span></div>
                {view.packUnit && <div className="text-sm text-muted-foreground">1 {trv(view.packUnit)} ({formatNumber(view.packSize!)} {trv(view.unit)}): {formatMoney(view.packPrice!)}</div>}
                <DialogDescription className={view.description ? "whitespace-pre-line break-words text-sm text-foreground" : "sr-only"}>{view.description || tr("{0} haqida", thing)}</DialogDescription>
              </div>
            </div>
            <div className="space-y-2 border-t border-border p-4">
              {viewLine && <div className="flex justify-between text-sm font-bold"><span>{tr("Savatda")}</span><span>{formatMoney(lineTotal(view, viewLine))}</span></div>}
              {view.inStock ? buy(view) : <p className="py-1 text-center text-muted-foreground">{tr("Hozir yo'q")}</p>}
            </div>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={ordersOpen} onOpenChange={setOrdersOpen}>
        <DialogContent className="flex max-h-[94dvh] w-[calc(100vw-1rem)] max-w-lg flex-col gap-0 overflow-hidden p-0">
          <div className="border-b border-border p-4 pr-12"><DialogTitle>{tr("Buyurtmalarim")}</DialogTitle><DialogDescription>{tr("Oxirgi buyurtmalaringiz va ularning holati.")}</DialogDescription></div>
          <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-4">
            {!orders?.length && <li className="py-10 text-center text-muted-foreground">{tr("Hali buyurtma bermagansiz")}</li>}
            {orders?.map(o => (
              <li key={o.id} className="space-y-1 py-3 text-sm">
                <div className="flex justify-between gap-3 font-medium"><span>№ {o.id}, {new Date(o.createdAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                  <span className={o.status === "cancelled" ? "text-red-500" : o.status === "delivered" ? "text-emerald-600" : "text-primary"}>{STATUS[o.status] ?? o.status}</span></div>
                {o.items.map((i, k) => <div key={k} className="flex justify-between gap-3 text-xs text-muted-foreground"><span className="min-w-0 break-words">{i.name}, {formatNumber(i.quantity)} {trv(i.unit)}</span><span className="shrink-0">{formatMoney(i.total)}</span></div>)}
                <div className="flex justify-between gap-3 font-bold"><span>{tr("Jami")}</span><span>{formatMoney(o.totalAmount)}</span></div>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>

      <Dialog open={open && lines.length > 0} onOpenChange={o => { if (!sending) setOpen(o); }}>
        <DialogContent className="flex max-h-[94dvh] w-[calc(100vw-1rem)] max-w-lg flex-col gap-0 overflow-hidden p-0">
          <div className="border-b border-border p-4 pr-12"><DialogTitle>{tr("Buyurtma berish")}</DialogTitle><DialogDescription>{tr("{0}larni tekshiring va ma'lumotlaringizni yozing.", thing)}</DialogDescription></div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <ul className="divide-y divide-border">
              {lines.map(({ l, p }) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg"><ProductPhoto url={p.imageUrl} category={p.category} cafe={shop.cafe} /></div>
                  <div className="min-w-0 flex-1 text-sm"><div className="break-words font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{formatNumber(toNumber(l.quantity) || 0)} {trv(l.byPack ? p.packUnit : p.unit)} × {formatNumber(priceOf(p, l.byPack))} = <b className="text-foreground">{formatMoney(lineTotal(p, l))}</b></div></div>
                  <div className="w-32 shrink-0">{quantity(p, l)}</div>
                  <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0 text-red-500" aria-label={tr("{0}: olib tashlash", p.name)} onClick={() => setCart(c => c.filter(x => x.id !== p.id))}><Trash2 className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
            <label className="block text-sm font-medium">{tr("Ismingiz *")}<Input className="mt-1" autoComplete="name" maxLength={100} value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} /></label>
            <div className="text-sm font-medium">{tr("Telefon raqamingiz *")}<div className="mt-1 font-normal"><PhoneInput value={customer.phone} onChange={phone => setCustomer(c => ({ ...c, phone }))} /></div></div>
            <div className="grid grid-cols-2 gap-2">
              {([["delivery", tr("Yetkazib berish")], ["pickup", tr("O'zim olib ketaman")]] as const).map(([k, label]) => <Button key={k} type="button" variant={delivery === k ? "default" : "outline"} aria-pressed={delivery === k} onClick={() => setDelivery(k)}>{label}</Button>)}
            </div>
            {delivery === "delivery" && <>
              <label className="block text-sm font-medium">{tr("Manzil")}<Input className="mt-1" autoComplete="street-address" maxLength={300} placeholder={tr("Ko'cha, uy, xonadon, mo'ljal")} value={customer.address} onChange={e => setCustomer({ ...customer, address: e.target.value })} /></label>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{tr("Lokatsiya")}{" "}{point ? <span className="font-normal text-emerald-600">{tr("belgilandi")}</span> : <span className="font-normal text-muted-foreground">{tr("(xaritani bosing)")}</span>}</span>
                  <Button type="button" size="sm" variant="outline" disabled={locating} onClick={locate}><LocateFixed className="mr-1 h-4 w-4" /> {locating ? tr("Aniqlanmoqda...") : tr("Turgan joyim")}</Button>
                </div>
                {locationError && <p className="text-xs text-red-500">{locationError}</p>}
                <LocationMap value={point} onChange={setPoint} />
              </div>
            </>}
            <label className="block text-sm font-medium">{tr("Izoh")}<Input className="mt-1" maxLength={300} placeholder={tr("Ixtiyoriy")} value={notes} onChange={e => setNotes(e.target.value)} /></label>
          </div>
          <div className="space-y-2 border-t border-border p-4">
            <div className="flex justify-between font-bold"><span>{tr("Jami")}</span><span>{formatMoney(Number(total.toFixed(2)))}</span></div>
            {(sendError || problem) && <p role="status" className={`text-sm ${sendError ? "text-red-500" : "text-muted-foreground"}`}>{sendError || problem}</p>}
            <Button className="h-11 w-full" disabled={!!problem || sending} onClick={submit}>{sending ? tr("Yuborilmoqda...") : tr("Buyurtma berish")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { ChevronDown, Copy, Eye, MapPin, Phone, Plus, Printer, QrCode, Search, ShoppingBag } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useLive } from "@/lib/live";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NewOrderDialog } from "./new-order-dialog";
import { Receipt, printReceipt, when, type Order } from "./order-receipt";
import { OrdersTabs } from "./orders-tabs";

type Payment = "cash" | "card" | "transfer";

export const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: "Yangi", cls: "bg-blue-500/15 text-blue-500" },
  accepted: { label: "Qabul qilindi", cls: "bg-amber-500/15 text-amber-600" },
  ready: { label: "Tayyor", cls: "bg-teal-500/15 text-teal-600" },
  delivering: { label: "Yo'lda", cls: "bg-purple-500/15 text-purple-500" },
  delivered: { label: "Topshirildi", cls: "bg-emerald-500/15 text-emerald-600" },
  cancelled: { label: "Bekor qilindi", cls: "bg-red-500/15 text-red-500" },
};
const PAYMENTS: { key: Payment; label: string }[] = [{ key: "cash", label: "Naqd" }, { key: "card", label: "Karta" }, { key: "transfer", label: "O'tkazma" }];
const shortWhen = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Shu holatdan o'tish mumkin bo'lganlari. Serverdagi NEXT (customer_orders.py) bilan bir xil bo'lsin. */
function nextStatuses(o: Order, courier: boolean): string[] {
  const delivery = o.deliveryType === "delivery";
  if (courier) return o.status === "ready" ? ["delivering"] : o.status === "delivering" ? ["delivered"] : [];
  if (o.status === "new") return ["accepted", "cancelled"];
  if (o.status === "accepted") return ["ready", "cancelled"];
  if (o.status === "ready") return [delivery ? "delivering" : "delivered", ...(delivery ? ["delivered"] : []), "cancelled"];
  if (o.status === "delivering") return ["delivered", "cancelled"];
  return [];
}

export const mapLink = (o: Order) => `https://www.google.com/maps?q=${o.latitude},${o.longitude}`;

/** Mijozlarga beriladigan sahifa: yoqish, havola va QR kod. */
function ShopLink({ venueId, isAdmin }: { venueId: number; isAdmin: boolean }) {
  const { toast } = useToast();
  const live = useLive();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const url = `${location.origin}/shop/${venueId}`;
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  useEffect(() => {
    apiFetch<{ onlineOrdersEnabled: boolean }>(`/api/venues/${venueId}/settings`).then(s => setEnabled(s.onlineOrdersEnabled)).catch(() => {});
  }, [venueId, live]);
  if (enabled === null) return null;

  const toggle = async (value: boolean) => {
    setSaving(true);
    try {
      await apiFetch(`/api/venues/${venueId}/settings`, { method: "PATCH", body: JSON.stringify({ onlineOrdersEnabled: value }) });
      setEnabled(value);
      toast({ title: value ? "Buyurtma sahifasi ochildi" : "Buyurtma sahifasi yopildi" });
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };
  const copy = () => navigator.clipboard.writeText(url).then(() => toast({ title: "Havola nusxalandi" }), () => toast({ title: "Nusxalab bo'lmadi", description: url, variant: "destructive" }));

  return (
    <Card><CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
      <label className="flex min-w-0 flex-1 basis-72 items-center gap-3">
        <Switch checked={enabled} disabled={!isAdmin || saving} onCheckedChange={toggle} aria-label="Onlayn buyurtma qabul qilish" />
        <span className="min-w-0">
          <span className="block text-sm font-medium">{enabled ? "Mijozlar onlayn buyurtma bera oladi" : "Onlayn buyurtma yopiq"}</span>
          <span className="block text-xs text-muted-foreground">
            {!enabled ? (isAdmin ? "Yoqsangiz, mahsulotlar va sotuv narxlari havolani ochgan har kimga ko'rinadi" : "Uni do'kon admini yoqadi")
              : local ? "Bu havola faqat shu kompyuterda ochiladi. Mijozga beradigan havolani saytning o'z manzilidan kirib oling" : "Havolani mijozlarga yuboring yoki QR kodni do'konga iling"}
          </span>
        </span>
      </label>
      {enabled && (
        <div className="flex flex-wrap items-center gap-2">
          <a href={url} target="_blank" rel="noreferrer" className="break-all text-sm text-primary underline">{url}</a>
          <Button size="sm" variant="outline" onClick={copy}><Copy className="mr-1 h-4 w-4" /> Nusxalash</Button>
          <Button size="sm" variant="outline" onClick={() => QRCode.toDataURL(url, { width: 640, margin: 2 }).then(setQr)}><QrCode className="mr-1 h-4 w-4" /> QR kod</Button>
        </div>
      )}
      <Dialog open={!!qr} onOpenChange={o => { if (!o) setQr(null); }}>
        <DialogContent className="max-w-xs">
          <DialogTitle>Buyurtma uchun QR kod</DialogTitle>
          <DialogDescription>Mijoz telefon kamerasi bilan skanerlasa, buyurtma sahifasi ochiladi.</DialogDescription>
          {qr && <img src={qr} alt="Buyurtma sahifasi QR kodi" className="w-full rounded-lg bg-white" />}
          {qr && <Button asChild><a href={qr} download="buyurtma-qr.png">Yuklab olish</a></Button>}
        </DialogContent>
      </Dialog>
    </CardContent></Card>
  );
}

export default function CustomerOrders() {
  const { user } = useAuth();
  const { toast } = useToast();
  const live = useLive();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [viewing, setViewing] = useState<Order | null>(null);
  const [paying, setPaying] = useState<Order | null>(null);
  const [payment, setPayment] = useState<Payment>("cash");
  const [busy, setBusy] = useState(false);
  const receiptRef = useRef<HTMLDivElement>(null);
  const shop = user?.venueName ?? "Do'kon";
  const role = (user?.role as string) ?? "";
  const courier = role === "warehouse_delivery";
  const canWrite = role === "shop_admin" || role === "shop_kassir"; // ishchi faqat ko'radi
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let stale = false;
    apiFetch<Order[]>("/api/retail/customer-orders")
      .then(o => { if (!stale) { setOrders(o); setError(""); } })
      .catch((err: Error) => { if (!stale) setError(err.message); });
    return () => { stale = true; };
  }, [live]);

  const q = search.trim().toLowerCase(), digits = q.replace(/\D/g, "");
  const filtered = (orders ?? []).filter(o => (status === "all" || o.status === status) && (!q
    || `${o.name} ${o.address ?? ""}`.toLowerCase().includes(q) || String(o.id) === q || (digits.length > 2 && (o.phone ?? "").includes(digits))));
  const pag = useTablePagination(filtered);

  const change = async (o: Order, next: string, paymentType?: Payment) => {
    if (busy) return;
    if (next === "cancelled" && !confirm(`${o.name}, buyurtma № ${o.id} bekor qilinsinmi? Uni qayta tiklab bo'lmaydi.`)) return;
    setBusy(true);
    try {
      const updated = await apiFetch<Order>(`/api/retail/customer-orders/${o.id}/status`, { method: "PATCH", body: JSON.stringify({ status: next, ...(paymentType && { paymentType }) }) });
      setOrders(list => (list ?? []).map(x => (x.id === updated.id ? updated : x)));
      setPaying(null);
      toast({ title: next === "delivered" ? "Topshirildi: savdo yozildi, qoldiq kamaydi" : `Buyurtma № ${o.id}: ${STATUS[next].label.toLowerCase()}` });
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  // Topshirishda avval to'lov turi so'raladi
  const pickStatus = (o: Order, next: string) => {
    if (next !== "delivered") { change(o, next); return; }
    setPayment("cash");
    setPaying(o);
  };

  return (
    <div className="space-y-4 p-4">
      <OrdersTabs />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Mijoz buyurtmalari</h1>
          <p className="text-sm text-muted-foreground">{courier ? "Tayyor bo'lgan va siz olgan buyurtmalar" : "Onlayn kelgan va telefon orqali yozib olingan buyurtmalar"}</p>
        </div>
        {canWrite && <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" /> Buyurtma yozish</Button>}
      </div>
      {canWrite && !!user?.venueId && <ShopLink venueId={user.venueId} isAdmin={role === "shop_admin"} />}

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Qidirish" placeholder="Ismi, telefoni yoki manzili..." value={search} onChange={e => { setSearch(e.target.value); pag.resetPage(); }} className="pl-10" />
        </div>
        <select aria-label="Holati" value={status} onChange={e => { setStatus(e.target.value); pag.resetPage(); }} className="h-9 rounded-md border border-input bg-input px-3 text-sm">
          <option value="all">Barcha holatlar</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </select>
      </div>

      {error && !orders ? <Card><CardContent className="py-8 text-center text-red-500">Buyurtmalar yuklanmadi: {error}</CardContent></Card>
        : !orders ? <div className="py-8 text-center text-muted-foreground">Yuklanmoqda...</div>
        : !filtered.length ? (
          <Card><CardContent className="py-8 text-center text-muted-foreground">
            <ShoppingBag className="mx-auto mb-2 h-10 w-10 opacity-30" />
            {orders.length ? "Hech narsa topilmadi" : courier ? "Hozir yetkaziladigan buyurtma yo'q" : "Hali mijoz buyurtmasi yo'q"}
          </CardContent></Card>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="whitespace-nowrap border-b bg-muted/50 text-left">
                    <th className="px-2 py-3 font-medium">Sana</th>
                    <th className="px-2 py-3 font-medium">Ismi</th>
                    <th className="px-2 py-3 font-medium">Telefon raqami</th>
                    <th className="px-2 py-3 font-medium">Manzili</th>
                    <th className="px-2 py-3 text-center font-medium">Lokatsiyasi</th>
                    <th className="px-2 py-3 text-center font-medium">Chek</th>
                    <th className="px-2 py-3 text-right font-medium">Jami summasi</th>
                    <th className="px-2 py-3 font-medium">Holati</th>
                  </tr>
                </thead>
                <tbody>
                  {pag.paginated.map(o => {
                    const s = STATUS[o.status] ?? STATUS.new;
                    const next = canWrite || courier ? nextStatuses(o, courier) : [];
                    const pill = `whitespace-nowrap rounded-full text-xs font-medium ${s.cls}`;
                    const address = o.deliveryType === "delivery" ? o.address ?? "Yozilmagan" : "O'zi olib ketadi";
                    return (
                      <tr key={o.id} className="whitespace-nowrap border-b last:border-0 hover:bg-muted/30">
                        <td className="px-2 py-2 text-muted-foreground" title={when(o.createdAt)}>{shortWhen(o.createdAt)}</td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="max-w-36 truncate font-medium" title={o.name}>{o.name}</span>
                            {o.isNew && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary" title="Yangi mijoz">Yangi</span>}
                            {o.source === "phone" && <span title="Telefon orqali yozilgan"><Phone aria-label="Telefon orqali" className="h-3 w-3 text-muted-foreground" /></span>}
                          </div>
                        </td>
                        <td className="px-2 py-2">{o.phone ? <a href={`tel:${o.phone}`} className="hover:text-primary hover:underline">{o.phone}</a> : "—"}</td>
                        <td className="px-2 py-2"><div className="max-w-40 truncate" title={o.notes ? `${address}. Izoh: ${o.notes}` : address}>{address}</div></td>
                        <td className="px-2 py-2 text-center">
                          {o.latitude != null && o.longitude != null
                            ? <a href={mapLink(o)} target="_blank" rel="noreferrer" title="Xaritada ochish" aria-label={`Buyurtma № ${o.id} lokatsiyasi`} className="inline-flex text-primary"><MapPin className="h-5 w-5" /></a>
                            : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setViewing(o)} title="Chekni ko'rish" aria-label={`Buyurtma № ${o.id} chekini ko'rish`}>
                            <Eye className="h-5 w-5" />
                          </Button>
                        </td>
                        <td className="px-2 py-2 text-right font-bold">{formatMoney(o.totalAmount)}</td>
                        <td className="px-2 py-2" title={o.courierName ? `Dastavkachi: ${o.courierName}` : undefined}>
                          {next.length ? (
                            <span className={`relative inline-flex items-center ${pill}`}>
                              <select aria-label={`Buyurtma № ${o.id} holati`} value={o.status} disabled={busy} onChange={e => pickStatus(o, e.target.value)}
                                className="cursor-pointer appearance-none bg-transparent py-1 pl-2.5 pr-6 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full">
                                <option value={o.status} className="bg-popover text-foreground">{s.label}</option>
                                {next.map(k => <option key={k} value={k} className="bg-popover text-foreground">{STATUS[k].label}</option>)}
                              </select>
                              <ChevronDown className="pointer-events-none absolute right-1.5 h-3.5 w-3.5" />
                            </span>
                          ) : <span className={`inline-block px-2.5 py-1 ${pill}`}>{s.label}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePagination {...pag} />
          </>
        )}

      {creating && <NewOrderDialog venueId={user!.venueId!} shop={shop} onClose={() => setCreating(false)}
        onCreated={o => { setCreating(false); setOrders(list => [o, ...(list ?? []).filter(x => x.id !== o.id)]); }} />}

      <Dialog open={!!viewing} onOpenChange={o => { if (!o) setViewing(null); }}>
        <DialogContent className="max-h-[92dvh] max-w-sm overflow-y-auto">
          <DialogTitle>Buyurtma cheki</DialogTitle>
          <DialogDescription className="sr-only">Mijoz buyurtmasidagi mahsulotlar va jami summa</DialogDescription>
          {viewing && <div ref={receiptRef} className="overflow-hidden rounded-lg border border-border"><Receipt order={viewing} shop={shop} /></div>}
          <Button onClick={() => receiptRef.current && printReceipt(receiptRef.current)}><Printer className="mr-1 h-4 w-4" /> Chop etish</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={!!paying} onOpenChange={o => { if (!o && !busy) setPaying(null); }}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Buyurtma topshirildimi?</DialogTitle>
          <DialogDescription>{paying && `${paying.name}, ${formatMoney(paying.totalAmount)}. Savdo yoziladi va qoldiq kamayadi, buni ortga qaytarib bo'lmaydi.`}</DialogDescription>
          <div className="text-sm font-medium">Mijoz qanday to'ladi?</div>
          <div className="grid grid-cols-3 gap-2">
            {PAYMENTS.map(p => <Button key={p.key} variant={payment === p.key ? "default" : "outline"} aria-pressed={payment === p.key} onClick={() => setPayment(p.key)}>{p.label}</Button>)}
          </div>
          <Button disabled={busy} onClick={() => paying && change(paying, "delivered", payment)}>{busy ? "Saqlanmoqda..." : "Topshirildi"}</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

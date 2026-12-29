import { useEffect, useRef, useState } from "react";
import { ChevronDown, Eye, MapPin, Phone, Plus, Printer, Search, Send, ShoppingBag } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useLive } from "@/lib/live";
import { ShopLink } from "@/components/shop-link";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NewOrderDialog } from "./new-order-dialog";
import { Receipt, printReceipt, when, type Order } from "./order-receipt";
import { OrdersTabs } from "./orders-tabs";
import { tr } from "@/lib/i18n";

type Payment = "cash" | "card" | "transfer";

export const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: tr("Yangi"), cls: "bg-blue-500/15 text-blue-500" },
  accepted: { label: tr("Qabul qilindi"), cls: "bg-amber-500/15 text-amber-600" },
  ready: { label: tr("Tayyor"), cls: "bg-teal-500/15 text-teal-600" },
  delivering: { label: tr("Yo'lda"), cls: "bg-purple-500/15 text-purple-500" },
  delivered: { label: tr("Topshirildi"), cls: "bg-emerald-500/15 text-emerald-600" },
  cancelled: { label: tr("Bekor qilindi"), cls: "bg-red-500/15 text-red-500" },
};
const PAYMENTS: { key: Payment; label: string }[] = [{ key: "cash", label: tr("Naqd") }, { key: "card", label: tr("Karta") }, { key: "transfer", label: tr("O'tkazma") }];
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
  const shop = user?.venueName ?? tr("Do'kon");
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
    if (next === "cancelled" && !confirm(tr("{0}, buyurtma № {1} bekor qilinsinmi? Uni qayta tiklab bo'lmaydi.", o.name, o.id))) return;
    setBusy(true);
    try {
      const updated = await apiFetch<Order>(`/api/retail/customer-orders/${o.id}/status`, { method: "PATCH", body: JSON.stringify({ status: next, ...(paymentType && { paymentType }) }) });
      setOrders(list => (list ?? []).map(x => (x.id === updated.id ? updated : x)));
      setPaying(null);
      toast({ title: next === "delivered" ? tr("Topshirildi: savdo yozildi, qoldiq kamaydi") : tr("Buyurtma № {0}: {1}", o.id, STATUS[next].label.toLowerCase()) });
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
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
          <h1 className="text-xl font-bold">{tr("Mijoz buyurtmalari")}</h1>
          <p className="text-sm text-muted-foreground">{courier ? tr("Tayyor bo'lgan va siz olgan buyurtmalar") : tr("Onlayn kelgan va telefon orqali yozib olingan buyurtmalar")}</p>
        </div>
        {canWrite && <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />{" "}{tr("Buyurtma yozish")}</Button>}
      </div>
      {canWrite && !!user?.venueId && <ShopLink venueId={user.venueId} isAdmin={role === "shop_admin"} />}

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label={tr("Qidirish")} placeholder={tr("Ismi, telefoni yoki manzili...")} value={search} onChange={e => { setSearch(e.target.value); pag.resetPage(); }} className="pl-10" />
        </div>
        <select aria-label={tr("Holati")} value={status} onChange={e => { setStatus(e.target.value); pag.resetPage(); }} className="h-9 rounded-md border border-input bg-input px-3 text-sm">
          <option value="all">{tr("Barcha holatlar")}</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </select>
      </div>

      {error && !orders ? <Card><CardContent className="py-8 text-center text-red-500">{tr("Buyurtmalar yuklanmadi: {0}", error)}</CardContent></Card>
        : !orders ? <div className="py-8 text-center text-muted-foreground">{tr("Yuklanmoqda...")}</div>
        : !filtered.length ? (
          <Card><CardContent className="py-8 text-center text-muted-foreground">
            <ShoppingBag className="mx-auto mb-2 h-10 w-10 opacity-30" />
            {orders.length ? tr("Hech narsa topilmadi") : courier ? tr("Hozir yetkaziladigan buyurtma yo'q") : tr("Hali mijoz buyurtmasi yo'q")}
          </CardContent></Card>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="whitespace-nowrap border-b bg-muted/50 text-left">
                    <th className="px-2 py-3 font-medium">{tr("Sana")}</th>
                    <th className="px-2 py-3 font-medium">{tr("Ismi")}</th>
                    <th className="px-2 py-3 font-medium">{tr("Telefon raqami")}</th>
                    <th className="px-2 py-3 font-medium">{tr("Manzili")}</th>
                    <th className="px-2 py-3 text-center font-medium">{tr("Lokatsiyasi")}</th>
                    <th className="px-2 py-3 text-center font-medium">{tr("Chek")}</th>
                    <th className="px-2 py-3 text-right font-medium">{tr("Jami summasi")}</th>
                    <th className="px-2 py-3 font-medium">{tr("Holati")}</th>
                  </tr>
                </thead>
                <tbody>
                  {pag.paginated.map(o => {
                    const s = STATUS[o.status] ?? STATUS.new;
                    const next = canWrite || courier ? nextStatuses(o, courier) : [];
                    const pill = `whitespace-nowrap rounded-full text-xs font-medium ${s.cls}`;
                    const address = o.deliveryType === "delivery" ? o.address ?? tr("Yozilmagan") : tr("O'zi olib ketadi");
                    return (
                      <tr key={o.id} className="whitespace-nowrap border-b last:border-0 hover:bg-muted/30">
                        <td className="px-2 py-2 text-muted-foreground" title={when(o.createdAt)}>{shortWhen(o.createdAt)}</td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="max-w-36 truncate font-medium" title={o.name}>{o.name}</span>
                            {o.isNew && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary" title={tr("Yangi mijoz")}>{tr("Yangi")}</span>}
                            {o.source === "phone" && <span title={tr("Telefon orqali yozilgan")}><Phone aria-label={tr("Telefon orqali")} className="h-3 w-3 text-muted-foreground" /></span>}
                            {o.source === "telegram" && <span title={tr("Telegram botdan")}><Send aria-label={tr("Telegram botdan")} className="h-3 w-3 text-sky-500" /></span>}
                          </div>
                        </td>
                        <td className="px-2 py-2">{o.phone ? <a href={`tel:${o.phone}`} className="hover:text-primary hover:underline">{o.phone}</a> : "—"}</td>
                        <td className="px-2 py-2"><div className="max-w-40 truncate" title={o.notes ? tr("{0}. Izoh: {1}", address, o.notes) : address}>{address}</div></td>
                        <td className="px-2 py-2 text-center">
                          {o.latitude != null && o.longitude != null
                            ? <a href={mapLink(o)} target="_blank" rel="noreferrer" title={tr("Xaritada ochish")} aria-label={tr("Buyurtma № {0} lokatsiyasi", o.id)} className="inline-flex text-primary"><MapPin className="h-5 w-5" /></a>
                            : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setViewing(o)} title={tr("Chekni ko'rish")} aria-label={tr("Buyurtma № {0} chekini ko'rish", o.id)}>
                            <Eye className="h-5 w-5" />
                          </Button>
                        </td>
                        <td className="px-2 py-2 text-right font-bold">{formatMoney(o.totalAmount)}</td>
                        <td className="px-2 py-2" title={o.courierName ? tr("Kuryer: {0}", o.courierName) : undefined}>
                          {next.length ? (
                            <span className={`relative inline-flex items-center ${pill}`}>
                              <select aria-label={tr("Buyurtma № {0} holati", o.id)} value={o.status} disabled={busy} onChange={e => pickStatus(o, e.target.value)}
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
          <DialogTitle>{tr("Buyurtma cheki")}</DialogTitle>
          <DialogDescription className="sr-only">{tr("Mijoz buyurtmasidagi mahsulotlar va jami summa")}</DialogDescription>
          {viewing && <div ref={receiptRef} className="overflow-hidden rounded-lg border border-border"><Receipt order={viewing} shop={shop} /></div>}
          <Button onClick={() => receiptRef.current && printReceipt(receiptRef.current)}><Printer className="mr-1 h-4 w-4" />{" "}{tr("Chop etish")}</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={!!paying} onOpenChange={o => { if (!o && !busy) setPaying(null); }}>
        <DialogContent className="max-w-sm">
          <DialogTitle>{tr("Buyurtma topshirildimi?")}</DialogTitle>
          <DialogDescription>{paying && tr("{0}, {1}. Savdo yoziladi va qoldiq kamayadi, buni ortga qaytarib bo'lmaydi.", paying.name, formatMoney(paying.totalAmount))}</DialogDescription>
          <div className="text-sm font-medium">{tr("Mijoz qanday to'ladi?")}</div>
          <div className="grid grid-cols-3 gap-2">
            {PAYMENTS.map(p => <Button key={p.key} variant={payment === p.key ? "default" : "outline"} aria-pressed={payment === p.key} onClick={() => setPayment(p.key)}>{p.label}</Button>)}
          </div>
          <Button disabled={busy} onClick={() => paying && change(paying, "delivered", payment)}>{busy ? tr("Saqlanmoqda...") : tr("Topshirildi")}</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bike, Check, ChefHat, MapPin, Navigation, Package, Phone, Printer, ShoppingBag, Truck, X, type LucideIcon } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { PaymentDialog, type PaymentType } from "@/components/payment-dialog";
import { ShopLink } from "@/components/shop-link";
import { TablePagination, useTablePagination } from "@/components/table-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { useOnlineOrders, type OnlineOrder } from "@/hooks/use-online-orders";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { formatMoney, roundTiyin } from "@/lib/money";
import { tr } from "@/lib/i18n";

type Status = OnlineOrder["status"];
const STATUS: Record<Status, { label: string; color: string; icon: LucideIcon }> = {
  new: { label: tr("Yangi"), color: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30", icon: Package },
  accepted: { label: tr("Qabul qilindi"), color: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30", icon: Check },
  preparing: { label: tr("Tayyorlanmoqda"), color: "bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30", icon: ChefHat },
  ready: { label: tr("Tayyor"), color: "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/30", icon: Check },
  delivering: { label: tr("Yetkazilmoqda"), color: "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30", icon: Bike },
  delivered: { label: tr("Topshirildi"), color: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30", icon: Check },
  cancelled: { label: tr("Bekor qilindi"), color: "bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30", icon: X },
};
const ACTION: Partial<Record<Status, string>> = {
  accepted: tr("Qabul qilish"), preparing: tr("Oshxonaga yuborish"), ready: tr("Tayyor bo'ldi"), delivering: tr("Yetkazishga olish"), delivered: tr("Topshirildi"), cancelled: tr("Bekor qilish"),
};
const isOpen = (o: OnlineOrder) => o.status !== "delivered" && o.status !== "cancelled";
const when = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Serverdagi CHANGES (online_orders.py) va ilovadagi nextStatuses bilan bir xil bo'lsin; ruxsatni baribir server tekshiradi. */
function nextStatuses(o: OnlineOrder, role?: string): Status[] {
  const boss = role === "admin", desk = boss || role === "kassir", front = desk || role === "dastavkachi";
  if (o.status === "preparing") return [...(desk || role === "oshpaz" ? ["ready" as const] : []), ...(boss ? ["cancelled" as const] : [])];
  if (!front || !isOpen(o)) return [];
  const next: Status = o.status === "new" ? "accepted" : o.status === "accepted" ? "preparing" : o.status === "ready" && o.deliveryType === "delivery" ? "delivering" : "delivered";
  return [next, ...(boss || o.status === "new" ? ["cancelled" as const] : [])];
}

/** Kafening onlayn buyurtmalari. `delivery` bo'lsa faqat yetkaziladiganlari, xaritasi bilan. */
export default function OnlineOrdersPage({ delivery = false }: { delivery?: boolean }) {
  const { user } = useAuth(), venueId = user?.venueId ?? 0, role = user?.role as string | undefined;
  const qc = useQueryClient(), { toast } = useToast();
  const { orders: all, off, isLoading, error } = useOnlineOrders();
  const [filter, setFilter] = useState<Status | "open">("open");
  const [paying, setPaying] = useState<OnlineOrder | null>(null);
  const [receipt, setReceipt] = useState<OnlineOrder | null>(null);
  const [onMap, setOnMap] = useState<number | null>(null);

  const orders = delivery ? all.filter(o => o.deliveryType === "delivery") : all;
  const shown = orders.filter(o => (filter === "open" ? isOpen(o) : o.status === filter));
  const { paginated, ...pages } = useTablePagination(shown);
  const located = (delivery && (shown.find(o => o.id === onMap) ?? shown.find(o => o.latitude != null))) || undefined;

  const update = useMutation({
    mutationFn: ({ id, status, paymentType }: { id: number; status: Status; paymentType?: PaymentType }) =>
      apiFetch(`/api/venues/${venueId}/online-orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, paymentType }) }),
    onSuccess: () => toast({ title: tr("Holat yangilandi") }),
    onError: (e: Error) => toast({ title: tr("Xatolik"), description: e.message, variant: "destructive" }),
    onSettled: () => { setPaying(null); qc.invalidateQueries({ queryKey: ["online-orders", venueId] }); },
  });
  const act = (o: OnlineOrder, status: Status) => {
    if (status === "delivered") setPaying(o); // avval pul qanday olingani so'raladi
    else if (status !== "cancelled" || window.confirm(tr("#{0} buyurtma bekor qilinsinmi?", o.id))) update.mutate({ id: o.id, status });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-foreground sm:text-2xl">{delivery ? tr("Yetkazib berish") : tr("Onlayn buyurtmalar")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{delivery ? tr("Mijozning manziliga olib boriladigan buyurtmalar") : tr("Mijozlar botda yoki sayt sahifasida bergan buyurtmalar")}</p>
      </div>

      {(role === "admin" || role === "kassir") && !!venueId && (off || !delivery) && <ShopLink venueId={venueId} isAdmin={role === "admin"} cafe />}

      {off ? (
        <Empty icon={ShoppingBag} title={tr("Onlayn buyurtma qabul qilish o'chirilgan")}
          text={role === "admin" ? tr("Yuqoridagi tugmani yoqing. Shundan keyin mijozlar havola yoki QR kod orqali buyurtma beradi va u shu yerda chiqadi.") : tr("Uni admin yoqadi")} />
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {(["open", ...Object.keys(STATUS)] as (Status | "open")[]).map(key => {
              const count = orders.filter(o => (key === "open" ? isOpen(o) : o.status === key)).length;
              return (
                <button key={key} role="tab" aria-selected={filter === key} onClick={() => { setFilter(key); pages.resetPage(); }}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${filter === key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                  {key === "open" ? tr("Ochiq") : STATUS[key].label}{count > 0 && <span className="ml-1 opacity-80">({count})</span>}
                </button>
              );
            })}
          </div>

          {error ? <Empty icon={X} title={tr("Buyurtmalar yuklanmadi")} text={(error as Error).message} />
            : isLoading ? <p className="py-12 text-center text-muted-foreground">{tr("Yuklanmoqda...")}</p>
            : !shown.length ? <Empty icon={delivery ? Truck : ShoppingBag} title={tr("Buyurtma yo'q")} text={tr("Mijoz buyurtma berishi bilan shu yerda chiqadi")} />
            : (
              <div className={delivery ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,380px)]" : ""}>
                <div className={`grid gap-3 md:grid-cols-2 ${delivery ? "lg:grid-cols-1 2xl:grid-cols-2" : "xl:grid-cols-3"}`}>
                  {paginated.map(o => {
                    const { icon: Icon, label, color } = STATUS[o.status];
                    return (
                      <article key={o.id} className={`flex flex-col overflow-hidden rounded-2xl border bg-card ${located?.id === o.id ? "border-primary" : "border-border"}`}>
                        <header className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/30 px-4 py-2.5">
                          <span className="font-bold text-foreground">#{o.id}</span>
                          <Badge variant="outline" className={`text-xs ${color}`}><Icon className="mr-1 h-3 w-3" />{label}</Badge>
                          {!delivery && <Badge variant="outline" className="text-xs">{o.deliveryType === "delivery" ? <><Bike className="mr-1 h-3 w-3" />{tr("Yetkazib berish")}</> : <><Package className="mr-1 h-3 w-3" />{tr("Olib ketish")}</>}</Badge>}
                          <span className="ml-auto text-xs text-muted-foreground">{when(o.createdAt)}</span>
                        </header>
                        <div className="space-y-1 border-b border-border px-4 py-2.5 text-xs text-muted-foreground">
                          <p className="text-sm font-semibold text-foreground">{o.customerName}{o.telegramUsername && <span className="ml-1.5 text-xs font-normal text-muted-foreground">@{o.telegramUsername}</span>}</p>
                          {o.customerPhone && <a href={`tel:${o.customerPhone}`} className="flex items-center gap-1.5 hover:text-primary"><Phone className="h-3 w-3" />{o.customerPhone}</a>}
                          {o.customerAddress && <p className="flex items-start gap-1.5"><MapPin className="mt-0.5 h-3 w-3 shrink-0" />{o.customerAddress}</p>}
                          {o.notes && <p className="text-foreground">{tr("Izoh: {0}", o.notes)}</p>}
                        </div>
                        <ul className="flex-1 space-y-1 px-4 py-2.5 text-sm">
                          {o.items.map((it, i) => (
                            <li key={i} className="flex justify-between gap-3"><span className="min-w-0 text-foreground">{it.name} <span className="text-muted-foreground">× {it.quantity}</span></span><span className="shrink-0">{formatMoney(roundTiyin(it.price * it.quantity))}</span></li>
                          ))}
                        </ul>
                        <div className="flex items-end justify-between gap-3 border-t border-border bg-muted/20 px-4 py-2.5">
                          <div className="text-xs text-muted-foreground">
                            {o.acceptedByName && <p>{tr("Qabul qildi:")} <span className="text-foreground">{o.acceptedByName}</span></p>}
                            {o.courierName && <p>{tr("Kuryer: {0}", o.courierName)}</p>}
                          </div>
                          <p className="shrink-0 font-bold text-foreground">{formatMoney(o.totalAmount)}</p>
                        </div>
                        <div className="flex flex-wrap gap-2 border-t border-border px-4 py-2.5">
                          {nextStatuses(o, role).map(s => <Button key={s} size="sm" variant={s === "cancelled" ? "outline" : "default"} className={s === "cancelled" ? "text-red-500" : ""} disabled={update.isPending} onClick={() => act(o, s)}>{ACTION[s]}</Button>)}
                          {delivery && o.latitude != null && <Button size="sm" variant="outline" onClick={() => setOnMap(o.id)}><MapPin className="mr-1 h-4 w-4" />{tr("Xarita")}</Button>}
                          <Button size="sm" variant="ghost" onClick={() => setReceipt(o)}>{tr("Chek")}</Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
                {delivery && <OrderMap order={located} />}
              </div>
            )}
          {shown.length > 0 && <TablePagination {...pages} />}
        </>
      )}

      {paying && <PaymentDialog order={paying} busy={update.isPending} onClose={() => setPaying(null)} onPick={paymentType => update.mutate({ id: paying.id, status: "delivered", paymentType })} />}
      {receipt && <Receipt order={receipt} shop={user?.venueName ?? "resca.uz"} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function Empty({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
      <Icon className="mx-auto mb-3 h-12 w-12 opacity-30" />
      <p className="font-medium text-foreground">{title}</p>
      <p className="mt-1 text-sm">{text}</p>
    </div>
  );
}

function OrderMap({ order }: { order?: OnlineOrder }) {
  const box = useRef<HTMLDivElement>(null), lat = order?.latitude, lng = order?.longitude;
  useEffect(() => {
    if (!box.current || lat == null || lng == null) return;
    const map = L.map(box.current).setView([lat, lng], 15);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap" }).addTo(map);
    L.circleMarker([lat, lng], { radius: 10, color: "#fff", weight: 3, fillColor: "#ff0000", fillOpacity: 1 }).addTo(map);
    return () => { map.remove(); };
  }, [lat, lng]);
  return (
    <aside className="rounded-xl border border-border bg-card p-3 lg:sticky lg:top-0">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground"><MapPin className="h-4 w-4 text-primary" />{order ? tr("#{0}, {1}", order.id, order.customerName) : tr("Xarita")}</h3>
      {lat != null && lng != null ? (
        <>
          <div ref={box} className="isolate h-72 overflow-hidden rounded-lg border border-border" />
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm text-primary hover:underline"><Navigation className="h-4 w-4" />{tr("Yo'l ko'rsatish")}</a>
        </>
      ) : <div className="flex h-40 items-center justify-center rounded-lg bg-muted px-4 text-center text-xs text-muted-foreground">{tr("Mijoz xaritada joyini belgilamagan")}</div>}
    </aside>
  );
}

function Receipt({ order: o, shop, onClose }: { order: OnlineOrder; shop: string; onClose: () => void }) {
  const paper = useRef<HTMLDivElement>(null);
  const print = () => {
    const w = window.open("", "_blank", "width=380,height=640");
    if (!w || !paper.current) return;
    w.document.write(`<title>#${o.id}</title><style>body{font:13px monospace;width:72mm;margin:0 auto;padding:4mm}p{margin:2px 0}[data-row]{display:flex;justify-content:space-between;gap:8px}[data-line]{border-top:1px dashed #000;margin:6px 0}[data-center]{text-align:center}</style>`);
    w.document.body.innerHTML = paper.current.innerHTML;
    w.document.close();
    w.focus();
    w.print();
    w.close();
  };
  const line = <div data-line className="my-2 border-t border-dashed border-black/40" />;
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xs">
        <DialogTitle>{tr("Chek #{0}", o.id)}</DialogTitle>
        <DialogDescription className="sr-only">{o.customerName}</DialogDescription>
        <div ref={paper} className="rounded-lg bg-white p-4 font-mono text-xs text-black">
          <p data-center className="text-center text-sm font-bold">{shop}</p>
          <p data-center className="text-center">{tr("Buyurtma № {0}", o.id)} · {when(o.createdAt)}</p>
          {line}
          <p>{tr("Mijoz:")} {o.customerName}</p>
          {o.customerPhone && <p>{tr("Tel:")} {o.customerPhone}</p>}
          <p>{o.deliveryType === "delivery" ? `${tr("Manzil:")} ${o.customerAddress || tr("xaritadagi joy")}` : tr("Olib ketish")}</p>
          {o.notes && <p>{tr("Izoh: {0}", o.notes)}</p>}
          {line}
          {o.items.map((it, i) => <p key={i} data-row className="flex justify-between gap-2"><span>{it.name} × {it.quantity}</span><span>{formatMoney(roundTiyin(it.price * it.quantity))}</span></p>)}
          {line}
          <p data-row className="flex justify-between gap-2 text-sm font-bold"><b>{tr("JAMI")}</b><b>{formatMoney(o.totalAmount)}</b></p>
        </div>
        <Button onClick={print}><Printer className="mr-1.5 h-4 w-4" />{tr("Chop etish")}</Button>
      </DialogContent>
    </Dialog>
  );
}

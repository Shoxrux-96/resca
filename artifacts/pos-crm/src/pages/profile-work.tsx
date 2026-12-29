import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Banknote, Clock, CreditCard, ArrowRightLeft } from "lucide-react";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { exactSum, formatMoney, formatNumber, type Amount } from "@/lib/money";
import { cafeLines, shopLines, staffMoney, type CafeSale, type Collected, type ShopSale } from "@/lib/staff-money";
import { tr } from "@/lib/i18n";
import { deliverySums, isoDay, useMyWork } from "./retail/my-work";
import { PanelState, Stat } from "./retail/panel-kit";
import { stockAttention, type Product } from "./retail/stock-attention";
import { useReport } from "./supplier/report-data";

/** Profildagi "Mening ishim": mobil ilovadagi profil bilan bir xil, har rolga o'z ko'rsatkichlari. */
function useLoad<T>(url: string) {
  const live = useLive();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { setData(null); }, [url]);
  useEffect(() => {
    let active = true;
    apiFetch<T>(url).then(d => { if (active) { setData(d); setError(""); } }).catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [url, live]);
  return { data, error };
}

type Period = "day" | "month";
function Head({ title, period, onPeriod, link }: { title: string; period?: Period; onPeriod?: (p: Period) => void; link?: { href: string; label: string } }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">{title}</h2>
      {onPeriod && <div className="flex gap-2">
        {([["day", tr("Bugun")], ["month", tr("Shu oy")]] as const).map(([key, label]) => (
          <Button key={key} size="sm" aria-pressed={period === key} variant={period === key ? "default" : "outline"} onClick={() => onPeriod(key)}>{label}</Button>
        ))}
      </div>}
      {link && <Link href={link.href} className="text-sm text-primary hover:underline">{link.label}</Link>}
    </div>
  );
}
const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>;
const periodStart = (p: Period, today: string) => (p === "day" ? today : `${today.slice(0, 7)}-01`);

function Parts({ title, note, total, parts, strong }: { title: string; note?: string; total: Amount; parts: { cash: Amount; card: Amount; transfer: Amount; debt?: Amount }; strong?: boolean }) {
  const rows = [[Banknote, tr("Naqd"), parts.cash, "text-green-600"], [CreditCard, tr("Karta"), parts.card, "text-blue-500"], [ArrowRightLeft, tr("O'tkazma"), parts.transfer, "text-purple-500"],
    ...(parts.debt === undefined ? [] : [[Clock, tr("Qarzga berilgan"), parts.debt, "text-amber-600"]])] as [typeof Banknote, string, Amount, string][];
  return (
    <div className={`space-y-2 rounded-xl border p-4 ${strong ? "border-primary bg-card" : "border-border bg-card"}`}>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold">{title}</span><Money value={total} className="text-lg font-bold" /></div>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {rows.map(([Icon, label, value, color]) => (
        <div key={label} className={`flex items-center gap-2 text-sm ${Number(value) ? "" : "opacity-50"}`}><Icon className={`h-4 w-4 ${color}`} /><span className="flex-1">{label}</span><span className="font-semibold">{formatMoney(value)}</span></div>
      ))}
    </div>
  );
}

/** Admin va kassir: bugungi savdosi va undirgan qarzi. */
function Seller({ cafe, venueId, id }: { cafe: boolean; venueId: number; id: number }) {
  const day = isoDay(new Date()), base = `/api/venues/${venueId}`;
  const sales = useLoad<(ShopSale & CafeSale)[]>(cafe ? `${base}/orders?dateFrom=${day}&dateTo=${day}` : `${base}/retail/sales?day=${day}`);
  const debts = useLoad<{ collectors: Collected[] }>(`${base}/debt-payments?start=${day}&end=${day}`);
  const m = sales.data && debts.data && staffMoney(cafe ? cafeLines(sales.data, id) : shopLines(sales.data, id), debts.data.collectors, id);
  return (
    <>
      <Head title={tr("Bugungi ishim")} link={cafe ? { href: "/admin/revenue", label: tr("Daromad & Foyda") } : { href: "/retail/daily-sales", label: tr("Kunlik sotuvlar") }} />
      {!m ? <PanelState error={sales.error || debts.error} /> : (
        <div className="space-y-3">
          <Parts title={tr("Savdo")} note={`${tr("{0} ta sotuv", m.count)}${m.returned !== "0" ? ` ${tr("· vozvrat {0}", formatMoney(m.returned))}` : ""}`} total={m.sold.total} parts={m.sold} />
          <Parts title={tr("Qarz undiruvi")} total={m.collected.total} parts={m.collected} />
          <Parts strong title={tr("Jami tushgan pul")} note={tr("savdo va undirilgan qarz")} total={m.received.total} parts={m.received} />
        </div>
      )}
    </>
  );
}

/** Do'kon dastavkachisi va ishchisi. */
function Worker({ courier }: { courier: boolean }) {
  const [period, setPeriod] = useState<Period>("day"), today = isoDay(new Date());
  const { data, error } = useMyWork(periodStart(period, today), today);
  const list = data?.deliveries ?? [], sums = deliverySums(list), by = (t: string) => exactSum(list.filter(d => d.paymentType === t).map(d => d.totalAmount));
  const created = data?.added.filter(a => a.isNew).length ?? 0;
  return (
    <>
      <Head title={tr("Mening ishim")} period={period} onPeriod={setPeriod} link={{ href: "/retail/my-report", label: tr("Hisobotlarim") }} />
      {!data ? <PanelState error={error} /> : (
        <div className="space-y-3">
          <Grid>
            {courier && <Stat label={tr("Topshirgan buyurtmalarim")} note={formatMoney(sums.total)}>{tr("{0} ta", list.length)}</Stat>}
            <Stat label={tr("Qo'shgan mahsulotlarim")} note={tr("Yangi: {0} ta, kirim: {1} ta", created, data.added.length - created)}>{tr("{0} ta", data.added.length)}</Stat>
          </Grid>
          {courier && <Parts title={tr("Mijozlardan olgan pulim")} total={sums.total} parts={{ cash: by("cash"), card: by("card"), transfer: by("transfer") }} />}
        </div>
      )}
    </>
  );
}

function Warehouse({ venueId }: { venueId: number }) {
  const month = isoDay(new Date()).slice(0, 7);
  const orders = useLoad<{ status: string; totalAmount: number; receivedAt?: string | null; createdAt: string }[]>("/api/retail/supplier-orders"), products = useLoad<Product[]>(`/api/venues/${venueId}/products`);
  const got = orders.data?.filter(o => o.status === "received" && isoDay(new Date(o.receivedAt ?? o.createdAt)).startsWith(month)) ?? [], s = products.data && stockAttention(products.data);
  return (
    <>
      <Head title={tr("Ombor holati")} link={{ href: "/retail/warehouse", label: tr("Ombor paneli") }} />
      {!orders.data || !s ? <PanelState error={orders.error || products.error} /> : (
        <Grid>
          <Stat label={tr("Shu oy qabul qilingan yuk")} note={formatMoney(exactSum(got.map(o => o.totalAmount)))}>{tr("{0} ta", got.length)}</Stat>
          <Stat label={tr("Qabul kutayotgan yuk")}>{tr("{0} ta", orders.data.filter(o => o.status === "pending").length)}</Stat>
          <Stat label={tr("Mahsulotlar")} note={tr("kam qolgan: {0} ta", s.low.length)}>{tr("{0} xil", products.data!.length)}</Stat>
          <Stat label={tr("Muddati o'tgan")}><span className={s.expired ? "text-red-500" : ""}>{tr("{0} ta", s.expired)}</span></Stat>
        </Grid>
      )}
    </>
  );
}

function Supplier() {
  const year = new Date().getFullYear(), { report, error } = useReport(year), t = report?.totals;
  return (
    <>
      <Head title={tr("{0}-yildagi ishim", year)} link={{ href: "/supplier/reports", label: tr("Hisobotlarim") }} />
      {!report || !t ? <PanelState error={error} /> : (
        <Grid>
          <Stat label={tr("Qabul qilingan summa")} note={tr("{0} ta yuk xati", t.acceptedCount)}><Money value={t.accepted} /></Stat>
          <Stat label={tr("Kutilmoqda")} note={tr("{0} ta yuk xati", t.pendingCount)}><Money value={t.pending} /></Stat>
          <Stat label={tr("Korxonalarim")} note={report.byShop.map(s => s.name).slice(0, 3).join(", ")}>{tr("{0} ta", report.byShop.length)}</Stat>
          <Stat label={tr("Rad etilgan")} note={formatMoney(t.rejected)}>{tr("{0} ta", t.rejectedCount)}</Stat>
        </Grid>
      )}
    </>
  );
}

type CafeWork = { orders: number; total: string; service: string; byPayment: Record<string, string>; dishes: { productId: number; productName: string; totalSold: number; revenue: number }[] };
/** Kafe ofitsianti, oshpazi va dastavkachisi. */
function Cafe({ role, venueId }: { role: string; venueId: number }) {
  const [period, setPeriod] = useState<Period>("day"), today = isoDay(new Date()), chef = role === "oshpaz", courier = role === "dastavkachi";
  const { data, error } = useLoad<CafeWork>(`/api/venues/${venueId}/my-work?start=${periodStart(period, today)}&end=${today}`), pay = (k: string) => data?.byPayment[k] ?? 0;
  return (
    <>
      <Head title={tr("Mening ishim")} period={period} onPeriod={setPeriod} />
      {!data ? <PanelState error={error} /> : (
        <div className="space-y-3">
          <Grid>
            <Stat label={courier ? tr("Topshirgan buyurtmalarim") : chef ? tr("Pishirgan buyurtmalarim") : tr("To'langan buyurtmalarim")}>{tr("{0} ta", data.orders)}</Stat>
            {chef ? <Stat label={tr("Pishirgan taomlarim")}>{tr("{0} ta", formatNumber(exactSum(data.dishes.map(d => d.totalSold))))}</Stat>
              : !courier && <Stat label={tr("Savdom")} note={Number(data.service) ? tr("xizmat haqi: {0}", formatMoney(data.service)) : undefined}><Money value={data.total} /></Stat>}
          </Grid>
          {courier && <Parts title={tr("Mijozlardan olgan pulim")} total={data.total} parts={{ cash: pay("cash"), card: pay("card"), transfer: pay("transfer") }} />}
          {!courier && data.dishes.length > 0 && (
            <div className="divide-y divide-border rounded-xl border border-border bg-card px-4 py-2 text-sm">
              <p className="py-2 font-semibold">{chef ? tr("Taomlar") : tr("Sotgan taomlarim")}</p>
              {data.dishes.slice(0, 10).map(d => <div key={d.productId} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{d.productName}</span><span className="shrink-0 text-muted-foreground">{tr("{0} ta{1}", formatNumber(d.totalSold), chef ? "" : `, ${formatMoney(d.revenue)}`)}</span></div>)}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function ProfileWork() {
  const { user } = useAuth(), role = (user?.role as string) ?? "", venueId = user?.venueId;
  if (role === "supplier") return <Supplier />;
  if (!user || !venueId) return null;
  if (["shop_admin", "shop_kassir", "admin", "kassir"].includes(role)) return <Seller cafe={!role.startsWith("shop_")} venueId={venueId} id={user.id} />;
  if (role === "warehouse_delivery" || role === "shop_worker") return <Worker courier={role === "warehouse_delivery"} />;
  if (role === "warehouse_manager") return <Warehouse venueId={venueId} />;
  return <Cafe role={role} venueId={venueId} />;
}

import { useEffect, useState } from "react";
import { BarChart3, ClipboardList, LayoutDashboard, MapPin, Package } from "lucide-react";
import { Money } from "@/components/money";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { formatMoney } from "@/lib/money";
import { mapLink } from "./customer-orders";
import { deliverySums, isoDay, useMyWork } from "./my-work";
import type { Order } from "./order-receipt";
import { PanelHeader, PanelState, Section, Stat } from "./panel-kit";
import { tr } from "@/lib/i18n";

function OrdersTable({ title, orders, empty }: { title: string; orders: Order[]; empty: string }) {
  return (
    <Section title={`${title} (${orders.length})`} link={{ href: "/retail/customer-orders", label: tr("Buyurtmalar") }} empty={orders.length ? null : empty}>
      <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Mijoz")}</th><th className="p-3 font-medium">{tr("Telefon")}</th><th className="p-3 font-medium">{tr("Manzil")}</th><th className="p-3 text-right font-medium">{tr("Summasi")}</th></tr></thead>
      <tbody>
        {orders.map(o => (
          <tr key={o.id} className="border-b last:border-0">
            <td className="max-w-40 truncate p-3 font-medium">{o.name}</td>
            <td className="p-3">{o.phone ? <a href={`tel:${o.phone}`} className="text-primary hover:underline">{o.phone}</a> : "—"}</td>
            <td className="p-3">
              <span className="flex items-center gap-2">
                {o.latitude != null && o.longitude != null && <a href={mapLink(o)} target="_blank" rel="noreferrer" title={tr("Xaritada ochish")} aria-label={tr("Buyurtma № {0} lokatsiyasi", o.id)} className="text-primary"><MapPin className="h-5 w-5" /></a>}
                <span className="max-w-56 truncate" title={o.address ?? undefined}>{o.address || (o.latitude == null ? "—" : tr("Xaritada"))}</span>
              </span>
            </td>
            <td className="p-3 text-right font-bold">{formatMoney(o.totalAmount)}</td>
          </tr>
        ))}
      </tbody>
    </Section>
  );
}

export default function CourierPanel() {
  const live = useLive();
  const day = isoDay(new Date());
  const { data: work, error: workError } = useMyWork(day, day);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<Order[]>("/api/retail/customer-orders")
      .then(o => { if (active) { setOrders(o); setError(""); } })
      .catch((e: Error) => { if (active) setError(e.message || tr("Buyurtmalar yuklanmadi")); });
    return () => { active = false; };
  }, [live]);

  if (!orders || !work) return <PanelState error={error || workError} />;
  const ready = orders.filter(o => o.status === "ready"), mine = orders.filter(o => o.status === "delivering");
  const sums = deliverySums(work.deliveries);

  return (
    <div className="space-y-6">
      <PanelHeader title={tr("Dashboard")} icon={LayoutDashboard} actions={[
        { href: "/retail/customer-orders", label: tr("Buyurtmalar"), icon: ClipboardList },
        { href: "/retail/products", label: tr("Mahsulotlar"), icon: Package },
        { href: "/retail/my-report", label: tr("Hisobotlarim"), icon: BarChart3 },
      ]} />
      {(error || workError) && <p className="text-sm text-red-500">{error || workError}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={tr("Olib ketishga tayyor")} note={tr("do'konda kutmoqda")}>{tr("{0} ta", ready.length)}</Stat>
        <Stat label={tr("Yo'lda")} note={tr("siz olgan buyurtmalar")}>{tr("{0} ta", mine.length)}</Stat>
        <Stat label={tr("Bugun topshirganim")} note={formatMoney(sums.total)}>{tr("{0} ta", work.deliveries.length)}</Stat>
        <Stat label={tr("Naqd olgan pulim")} note={tr("Karta va o'tkazma: {0}", formatMoney(sums.bank))}><Money value={sums.cash} /></Stat>
      </div>
      <OrdersTable title={tr("Yo'ldagi buyurtmalarim")} orders={mine} empty={tr("Yo'lda buyurtma yo'q")} />
      <OrdersTable title={tr("Olib ketishga tayyor")} orders={ready} empty={tr("Tayyor buyurtma yo'q")} />
    </div>
  );
}

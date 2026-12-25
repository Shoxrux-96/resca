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

function OrdersTable({ title, orders, empty }: { title: string; orders: Order[]; empty: string }) {
  return (
    <Section title={`${title} (${orders.length})`} link={{ href: "/retail/customer-orders", label: "Buyurtmalar" }} empty={orders.length ? null : empty}>
      <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">Mijoz</th><th className="p-3 font-medium">Telefon</th><th className="p-3 font-medium">Manzil</th><th className="p-3 text-right font-medium">Summasi</th></tr></thead>
      <tbody>
        {orders.map(o => (
          <tr key={o.id} className="border-b last:border-0">
            <td className="max-w-40 truncate p-3 font-medium">{o.name}</td>
            <td className="p-3">{o.phone ? <a href={`tel:${o.phone}`} className="text-primary hover:underline">{o.phone}</a> : "—"}</td>
            <td className="p-3">
              <span className="flex items-center gap-2">
                {o.latitude != null && o.longitude != null && <a href={mapLink(o)} target="_blank" rel="noreferrer" title="Xaritada ochish" aria-label={`Buyurtma № ${o.id} lokatsiyasi`} className="text-primary"><MapPin className="h-5 w-5" /></a>}
                <span className="max-w-56 truncate" title={o.address ?? undefined}>{o.address || (o.latitude == null ? "—" : "Xaritada")}</span>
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
      .catch((e: Error) => { if (active) setError(e.message || "Buyurtmalar yuklanmadi"); });
    return () => { active = false; };
  }, [live]);

  if (!orders || !work) return <PanelState error={error || workError} />;
  const ready = orders.filter(o => o.status === "ready"), mine = orders.filter(o => o.status === "delivering");
  const sums = deliverySums(work.deliveries);

  return (
    <div className="space-y-6">
      <PanelHeader title="Dashboard" icon={LayoutDashboard} actions={[
        { href: "/retail/customer-orders", label: "Buyurtmalar", icon: ClipboardList },
        { href: "/retail/products", label: "Mahsulotlar", icon: Package },
        { href: "/retail/my-report", label: "Hisobotlarim", icon: BarChart3 },
      ]} />
      {(error || workError) && <p className="text-sm text-red-500">{error || workError}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Olib ketishga tayyor" note="do'konda kutmoqda">{ready.length} ta</Stat>
        <Stat label="Yo'lda" note="siz olgan buyurtmalar">{mine.length} ta</Stat>
        <Stat label="Bugun topshirganim" note={formatMoney(sums.total)}>{work.deliveries.length} ta</Stat>
        <Stat label="Naqd olgan pulim" note={`Karta va o'tkazma: ${formatMoney(sums.bank)}`}><Money value={sums.cash} /></Stat>
      </div>
      <OrdersTable title="Yo'ldagi buyurtmalarim" orders={mine} empty="Yo'lda buyurtma yo'q" />
      <OrdersTable title="Olib ketishga tayyor" orders={ready} empty="Tayyor buyurtma yo'q" />
    </div>
  );
}

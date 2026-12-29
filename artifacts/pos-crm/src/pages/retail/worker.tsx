import { useEffect, useState } from "react";
import { BarChart3, ClipboardList, LayoutDashboard, Package } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { formatNumber } from "@/lib/money";
import { LOW_STOCK_LIMIT } from "@/lib/stock";
import { STATUS } from "./customer-orders";
import { isoDay, useMyWork } from "./my-work";
import type { Order } from "./order-receipt";
import { PanelHeader, PanelState, Section, Stat } from "./panel-kit";
import { StockTables, stockAttention, type Product } from "./stock-attention";
import { tr, trv } from "@/lib/i18n";

export default function WorkerPanel() {
  const { user } = useAuth();
  const venueId = user?.venueId;
  const live = useLive();
  const day = isoDay(new Date());
  const { data: work, error: workError } = useMyWork(day, day);
  const [data, setData] = useState<{ products: Product[]; orders: Order[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!venueId) return;
    let active = true;
    Promise.all([apiFetch<Product[]>(`/api/venues/${venueId}/products`), apiFetch<Order[]>("/api/retail/customer-orders")])
      .then(([products, orders]) => { if (active) { setData({ products, orders }); setError(""); } })
      .catch((e: Error) => { if (active) setError(e.message || tr("Ma'lumotni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [venueId, live]);

  if (!data || !work) return <PanelState error={error || workError} />;
  const stock = stockAttention(data.products);
  const waiting = data.orders.filter(o => o.status === "new" || o.status === "accepted");

  return (
    <div className="space-y-6">
      <PanelHeader title={tr("Dashboard")} icon={LayoutDashboard} actions={[
        { href: "/retail/products", label: tr("Mahsulotlar"), icon: Package },
        { href: "/retail/customer-orders", label: tr("Buyurtmalar"), icon: ClipboardList },
        { href: "/retail/my-report", label: tr("Hisobotlarim"), icon: BarChart3 },
      ]} />
      {(error || workError) && <p className="text-sm text-red-500">{error || workError}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={tr("Yig'iladigan buyurtmalar")} note={tr("yangi va qabul qilingan")}>{tr("{0} ta", waiting.length)}</Stat>
        <Stat label={tr("Bugun qo'shganim")} note={tr("yangi mahsulot va kirim")}>{tr("{0} ta", work.added.length)}</Stat>
        <Stat label={tr("Kam qolgan va tugagan")} note={tr("qoldig'i {0} va undan kam", LOW_STOCK_LIMIT)}><span className={stock.low.length ? "text-amber-500" : ""}>{tr("{0} ta", stock.low.length)}</span></Stat>
        <Stat label={tr("Muddati o'tgan")} note={tr("7 kun ichida tugaydigani: {0} ta", stock.expiring.length - stock.expired)}><span className={stock.expired ? "text-red-500" : ""}>{tr("{0} ta", stock.expired)}</span></Stat>
      </div>
      <Section title={tr("Yig'iladigan buyurtmalar ({0})", waiting.length)} link={{ href: "/retail/customer-orders", label: tr("Hammasi") }} empty={waiting.length ? null : tr("Kutayotgan buyurtma yo'q")}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Mijoz")}</th><th className="p-3 font-medium">{tr("Mahsulotlar")}</th><th className="p-3 font-medium">{tr("Holati")}</th></tr></thead>
        <tbody>
          {waiting.slice(0, 10).map(o => {
            const items = o.items.map(i => `${i.name} × ${formatNumber(i.quantity)} ${trv(i.unit)}`).join(", ");
            return (
              <tr key={o.id} className="border-b last:border-0">
                <td className="max-w-40 truncate p-3 font-medium">{o.name}</td>
                <td className="max-w-md truncate p-3" title={items}>{items}</td>
                <td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</span></td>
              </tr>
            );
          })}
        </tbody>
      </Section>
      <StockTables {...stock} link={{ href: "/retail/products", label: tr("Mahsulotlar") }} />
    </div>
  );
}

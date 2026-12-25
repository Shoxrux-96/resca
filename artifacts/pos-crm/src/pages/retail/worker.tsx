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
      .catch((e: Error) => { if (active) setError(e.message || "Ma'lumotni yuklab bo'lmadi"); });
    return () => { active = false; };
  }, [venueId, live]);

  if (!data || !work) return <PanelState error={error || workError} />;
  const stock = stockAttention(data.products);
  const waiting = data.orders.filter(o => o.status === "new" || o.status === "accepted");

  return (
    <div className="space-y-6">
      <PanelHeader title="Dashboard" icon={LayoutDashboard} actions={[
        { href: "/retail/products", label: "Mahsulotlar", icon: Package },
        { href: "/retail/customer-orders", label: "Buyurtmalar", icon: ClipboardList },
        { href: "/retail/my-report", label: "Hisobotlarim", icon: BarChart3 },
      ]} />
      {(error || workError) && <p className="text-sm text-red-500">{error || workError}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Yig'iladigan buyurtmalar" note="yangi va qabul qilingan">{waiting.length} ta</Stat>
        <Stat label="Bugun qo'shganim" note="yangi mahsulot va kirim">{work.added.length} ta</Stat>
        <Stat label="Kam qolgan va tugagan" note={`qoldig'i ${LOW_STOCK_LIMIT} va undan kam`}><span className={stock.low.length ? "text-amber-500" : ""}>{stock.low.length} ta</span></Stat>
        <Stat label="Muddati o'tgan" note={`7 kun ichida tugaydigani: ${stock.expiring.length - stock.expired} ta`}><span className={stock.expired ? "text-red-500" : ""}>{stock.expired} ta</span></Stat>
      </div>
      <Section title={`Yig'iladigan buyurtmalar (${waiting.length})`} link={{ href: "/retail/customer-orders", label: "Hammasi" }} empty={waiting.length ? null : "Kutayotgan buyurtma yo'q"}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">Mijoz</th><th className="p-3 font-medium">Mahsulotlar</th><th className="p-3 font-medium">Holati</th></tr></thead>
        <tbody>
          {waiting.slice(0, 10).map(o => {
            const items = o.items.map(i => `${i.name} × ${formatNumber(i.quantity)} ${i.unit}`).join(", ");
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
      <StockTables {...stock} link={{ href: "/retail/products", label: "Mahsulotlar" }} />
    </div>
  );
}

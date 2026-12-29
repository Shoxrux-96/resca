import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ClipboardList, LayoutDashboard, Truck, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { formatMoney } from "@/lib/money";
import { LOW_STOCK_LIMIT } from "@/lib/stock";
import { PanelHeader, PanelState, Section, Stat } from "./panel-kit";
import { StockTables, stockAttention, type Product } from "./stock-attention";
import type { SupplierOrder } from "./supplier-orders";
import { tr } from "@/lib/i18n";

export default function WarehousePanel() {
  const { user } = useAuth();
  const venueId = user?.venueId;
  const live = useLive();
  const [data, setData] = useState<{ products: Product[]; orders: SupplierOrder[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!venueId) return;
    let active = true;
    Promise.all([
      apiFetch<Product[]>(`/api/venues/${venueId}/products`),
      apiFetch<SupplierOrder[]>("/api/retail/supplier-orders"),
    ])
      .then(([products, orders]) => { if (active) { setData({ products, orders }); setError(""); } })
      .catch((e: Error) => { if (active) setError(e.message || tr("Ma'lumotni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [venueId, live]);

  if (!data) return <PanelState error={error} />;
  const waiting = data.orders.filter(o => o.status === "pending");
  const stock = stockAttention(data.products);
  const { low, out, expiring, expired } = stock;

  return (
    <div className="space-y-6">
      <PanelHeader title={tr("Ombor paneli")} icon={LayoutDashboard} actions={[
        { href: "/retail/supplier-orders", label: tr("Yuk qabul qilish"), icon: ClipboardList },
        { href: "/retail/inventory", label: tr("Omborxona"), icon: Warehouse },
        { href: "/retail/suppliers", label: tr("Ta'minotchilar"), icon: Truck },
      ]} />
      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={tr("Qabul kutayotgan yuk")} note={tr("ta'minotchi buyurtmalari")}>{tr("{0} ta", waiting.length)}</Stat>
        <Stat label={tr("Tugagan mahsulot")} note={tr("qoldig'i yo'q")}><span className={out ? "text-red-500" : ""}>{tr("{0} ta", out)}</span></Stat>
        <Stat label={tr("Kam qolgan")} note={tr("qoldig'i {0} va undan kam", LOW_STOCK_LIMIT)}><span className={low.length > out ? "text-amber-500" : ""}>{tr("{0} ta", low.length - out)}</span></Stat>
        <Stat label={tr("Muddati o'tgan")} note={tr("7 kun ichida tugaydigani: {0} ta", expiring.length - expired)}><span className={expired ? "text-red-500" : ""}>{tr("{0} ta", expired)}</span></Stat>
      </div>

      <Section title={tr("Qabul kutayotgan yuklar ({0})", waiting.length)} link={{ href: "/retail/supplier-orders", label: tr("Hammasi") }}
        empty={waiting.length ? null : tr("Kutayotgan yuk yo'q")}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Sana")}</th><th className="p-3 font-medium">{tr("Ta'minotchi")}</th><th className="p-3 font-medium">{tr("Yuk xati")}</th><th className="p-3 text-right font-medium">{tr("Mahsulotlar")}</th><th className="p-3 text-right font-medium">{tr("Summasi")}</th><th className="p-3" /></tr></thead>
        <tbody>
          {waiting.slice(0, 8).map(o => (
            <tr key={o.id} className="border-b last:border-0">
              <td className="p-3">{new Date(o.createdAt).toLocaleDateString("ru-RU")}</td>
              <td className="max-w-48 truncate p-3 font-medium">{o.supplierName ?? "—"}</td>
              <td className="p-3">{o.waybill ? `№ ${o.waybill.number}` : "—"}</td>
              <td className="p-3 text-right">{tr("{0} xil", o.items.length)}</td>
              <td className="p-3 text-right font-bold">{formatMoney(o.totalAmount)}</td>
              <td className="p-3 text-right"><Button asChild size="sm" variant="outline"><Link href="/retail/supplier-orders">{tr("Ko'rib chiqish")}</Link></Button></td>
            </tr>
          ))}
        </tbody>
      </Section>

      <StockTables {...stock} link={{ href: "/retail/inventory", label: tr("Omborxona") }} />
    </div>
  );
}

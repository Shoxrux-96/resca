import { useEffect, useState } from "react";
import { useLive } from "@/lib/live";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { FileText, Plus, Truck, Undo2 } from "lucide-react";
import { WaybillDialog, type Shop } from "../retail/waybill-dialog";
import type { SupplierOrder } from "../retail/supplier-orders";
import { tr } from "@/lib/i18n";

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: tr("Do'kon ko'rib chiqmoqda"), cls: "bg-amber-500/15 text-amber-600" },
  received: { label: tr("Qabul qilindi"), cls: "bg-emerald-500/15 text-emerald-600" },
  cancelled: { label: tr("Qabul qilinmadi"), cls: "bg-red-500/15 text-red-500" },
};
// Server shu sababni yozadi (supplier_portal.py, WITHDRAWN)
const WITHDRAWN = { reason: "Ta'minotchi qaytarib oldi", label: tr("Qaytarib olindi"), cls: "bg-muted text-muted-foreground" };
const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);

export default function SupplierWaybills() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [shops, setShops] = useState<Shop[]>([]);
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<SupplierOrder | null>(null);
  const live = useLive();

  const load = () => Promise.all([apiFetch<Shop[]>("/api/supplier/shops"), apiFetch<SupplierOrder[]>("/api/supplier/waybills")])
    .then(([s, o]) => { setShops(s); setOrders(o); })
    .catch((err: Error) => { toast({ title: tr("Ma'lumotlar yuklanmadi"), description: err.message, variant: "destructive" }); })
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, [live]);

  const withdraw = async (o: SupplierOrder) => {
    if (!confirm(tr("Yuk xati № {0} qaytarib olinsinmi?", o.waybill?.number))) return;
    try {
      await apiFetch(`/api/supplier/waybills/${o.id}/cancel`, { method: "POST" });
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    }
    load();
  };

  const pag = useTablePagination(orders);
  if (loading) return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Truck className="h-6 w-6" />{" "}{tr("Yuk xatlarim")}</h1>
          <p className="text-sm text-muted-foreground">{tr("Do'kon yuk xatini qabul qilsa, tovar uning omboriga kiradi")}</p>
        </div>
        <Button onClick={() => setCreating(true)} disabled={!shops.length}><Plus className="mr-2 h-4 w-4" />{" "}{tr("Yangi yuk xati")}</Button>
      </div>
      {!orders.length ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">
          <Truck className="mx-auto mb-2 h-10 w-10 opacity-30" />
          {shops.length ? tr("Hali yuk xati yubormagansiz") : tr("Sizga hozircha birorta do'kon ochiq emas. Do'kon admini bilan bog'laning.")}
        </CardContent></Card>
      ) : (<>
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left whitespace-nowrap">
                <th className="p-3 font-medium">№</th>
                <th className="p-3 font-medium">{tr("Sana")}</th>
                <th className="p-3 font-medium">{tr("Korxona")}</th>
                <th className="p-3 text-right font-medium">{tr("Mahsulotlar")}</th>
                <th className="p-3 text-right font-medium">{tr("Summasi")}</th>
                <th className="p-3 font-medium">{tr("Holati")}</th>
                <th className="p-3 text-right font-medium">{tr("Amallar")}</th>
              </tr>
            </thead>
            <tbody>
              {pag.paginated.map(o => {
                const withdrawn = o.status === "cancelled" && o.cancelReason === WITHDRAWN.reason;
                const s = withdrawn ? WITHDRAWN : STATUS[o.status] ?? STATUS.pending;
                return (
                  <tr key={o.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3 font-medium">{o.waybill?.number}</td>
                    <td className="whitespace-nowrap p-3">{o.waybill?.docDate.split("-").reverse().join(".")}</td>
                    <td className="min-w-32 p-3">{o.waybill?.toName}</td>
                    <td className="whitespace-nowrap p-3 text-right">{tr("{0} ta", o.items.length)}</td>
                    <td className="whitespace-nowrap p-3 text-right font-medium">{tr("{0} so'm", fmt(o.totalAmount))}</td>
                    <td className="p-3">
                      <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>
                      {o.cancelReason && !withdrawn && <div className="mt-1 max-w-56 break-words text-xs text-muted-foreground">{o.cancelReason}</div>}
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setViewing(o)}><FileText className="mr-1 h-4 w-4" />{" "}{tr("Ko'rish")}</Button>
                        {o.status === "pending" && <Button size="sm" variant="outline" className="text-red-500 hover:text-red-500" onClick={() => withdraw(o)}><Undo2 className="mr-1 h-4 w-4" />{" "}{tr("Qaytarish")}</Button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent></Card>
        <TablePagination {...pag} />
      </>)}
      <WaybillDialog
        open={creating || !!viewing} order={viewing} shops={shops} releasedBy={user?.name ?? ""}
        onClose={() => { setCreating(false); setViewing(null); }}
        onCreated={() => { setCreating(false); load(); }}
      />
    </div>
  );
}

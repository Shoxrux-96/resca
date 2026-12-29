import { useLive } from "@/lib/live";
import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Plus, Truck, X, CheckCircle2, Clock, AlertTriangle, Search, FileText, Trash2 } from "lucide-react";
import { apiFetch, formatId } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/money";
import { WaybillDialog } from "./waybill-dialog";
import { AcceptDialog } from "./accept-dialog";
import { OrdersTabs } from "./orders-tabs";
import { tr, trv } from "@/lib/i18n";



export type Supplier = { id: number; name: string; phone: string; companyName: string | null };
export type Product = {
  id: number; name: string; price: number; costPrice?: number | null; lastCostPrice?: number | null; barcode: string | null;
  unit: string; packUnit?: string | null; packSize?: number | null;
};
export type OrderItem = {
  id: number; unitSize: number; barcode: string | null; expiryDate: string | null; productId: number | null; productName: string | null; unit: string | null; quantity: number; unitPrice: number; total: number;
};
type Waybill = { id: number; number: string; docDate: string; fromName: string; toName: string; releasedBy: string | null; receivedBy: string | null };
export type SupplierOrder = {
  id: number;
  supplierId: number | null;
  supplierName: string | null;
  status: string;
  totalAmount: number;
  notes: string | null;
  createdAt: string;
  items: OrderItem[];
  waybill: Waybill | null;
  fromSupplier: boolean;
  cancelReason: string | null;
};

export default function SupplierOrders() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  // "new" — yangi yuk xati, buyurtma — saqlangan yuk xatini ko'rish
  const [waybill, setWaybill] = useState<"new" | SupplierOrder | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [confirm, setConfirm] = useState<{ order: SupplierOrder; status: "received" | "cancelled" } | null>(null);
  const [updating, setUpdating] = useState(false);
  const [accepting, setAccepting] = useState<SupplierOrder | null>(null);
  const [reason, setReason] = useState("");
  const [removing, setRemoving] = useState<SupplierOrder | null>(null);

  const live = useLive();
  useEffect(() => {
    if (!venueId) return;
    Promise.all([
      apiFetch<SupplierOrder[]>("/api/retail/supplier-orders"),
      apiFetch<Supplier[]>("/api/retail/suppliers"),
      apiFetch<Product[]>(`/api/venues/${venueId}/products`),
    ]).then(([o, s, p]) => {
      setOrders(o);
      setSuppliers(s);
      setProducts(p);
    }).catch((err: Error) => {
      toast({ title: tr("Ma'lumotlar yuklanmadi"), description: err.message, variant: "destructive" });
    }).finally(() => setLoading(false));
  }, [venueId, live]);

  // Qabul/bekor qilish qoldiq va tan narxga ta'sir qiladi: kassirga ochilmaydi
  const canChangeStatus = user?.role !== "shop_kassir";

  const handleStatus = async () => {
    if (!confirm) return;
    const { order, status } = confirm;
    setUpdating(true);
    try {
      const updated = await apiFetch<SupplierOrder>(`/api/retail/supplier-orders/${order.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, reason: status === "cancelled" ? reason.trim() || null : null }),
      });
      setOrders(prev => prev.map(o => (o.id === updated.id ? updated : o)));
      toast({ title: status === "received" ? tr("Buyurtma qabul qilindi, qoldiq oshirildi") : tr("Buyurtma bekor qilindi") });
      setConfirm(null);
      setReason("");
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    } finally {
      setUpdating(false);
    }
  };

  // Admin va kassir faqat bekor qilingan buyurtmani o'chira oladi
  const handleDelete = async () => {
    if (!removing) return;
    setUpdating(true);
    try {
      await apiFetch(`/api/retail/supplier-orders/${removing.id}`, { method: "DELETE" });
      setOrders(prev => prev.filter(o => o.id !== removing.id));
      toast({ title: tr("Buyurtma o'chirildi") });
      setRemoving(null);
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    } finally {
      setUpdating(false);
    }
  };

  const statusIcon = (s: string) => {
    if (s === "received") return <CheckCircle2 className="h-4 w-4 text-emerald-500" />;
    if (s === "pending") return <Clock className="h-4 w-4 text-yellow-500" />;
    return <AlertTriangle className="h-4 w-4 text-amber-500" />;
  };
  const statusLabel = (s: string) => {
    const map: Record<string, string> = { pending: tr("Kutilmoqda"), received: tr("Qabul qilindi"), cancelled: tr("Bekor") };
    return map[s] || s;
  };

  const filtered = orders.filter(o => {
    if (statusFilter !== "all" && o.status !== statusFilter) return false;
    if (search && !(o.supplierName ?? "").toLowerCase().includes(search.toLowerCase()) && !String(o.id).includes(search) && !(o.waybill?.number ?? "").includes(search)) return false;
    return true;
  });

  const pag = useTablePagination(filtered);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="p-4 space-y-4">
      <OrdersTabs />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{tr("Ta'minotchi Buyurtmalari")}</h1>
          <p className="text-sm text-muted-foreground">{tr("Ta'minotchilardan tovar buyurtma qilish")}</p>
        </div>
        <Button onClick={() => setWaybill("new")}>
          <Plus className="h-4 w-4 mr-2" />{" "}{tr("Yangi buyurtma")}
        </Button>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder={tr("Qidirish...")} value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Barchasi")}</SelectItem>
            <SelectItem value="pending">{tr("Kutilmoqda")}</SelectItem>
            <SelectItem value="received">{tr("Qabul qilindi")}</SelectItem>
            <SelectItem value="cancelled">{tr("Bekor")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Orders list */}
      {filtered.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground">
          <Truck className="h-10 w-10 mx-auto mb-2 opacity-30" />
          {tr("Buyurtmalar mavjud emas")}
        </CardContent></Card>
      ) : (
        <>
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="whitespace-nowrap border-b bg-muted/50 text-left">
                <th className="p-3 font-medium">{tr("ID")}</th>
                <th className="p-3 font-medium">{tr("Sana")}</th>
                <th className="p-3 font-medium">{tr("Ta'minotchi")}</th>
                <th className="p-3 font-medium">{tr("Mahsulotlar")}</th>
                <th className="p-3 text-right font-medium">{tr("Summasi")}</th>
                <th className="p-3 font-medium">{tr("Holati")}</th>
                <th className="p-3 text-right font-medium">{tr("Amallar")}</th>
              </tr>
            </thead>
            <tbody>
              {pag.paginated.map(o => {
                // To'liq ro'yxat yuk xatida; yuk xati yo'q eski buyurtmada hammasi shu yerda ko'rinadi
                const shown = o.waybill && o.items.length > 3 ? o.items.slice(0, 2) : o.items;
                return (
                  <tr key={o.id} className="border-b align-top last:border-0 hover:bg-muted/30">
                    <td className="p-3 font-mono text-muted-foreground">{formatId(o.id)}</td>
                    <td className="whitespace-nowrap p-3">
                      {new Date(o.createdAt).toLocaleDateString("ru-RU")}
                      <div className="text-xs text-muted-foreground">{new Date(o.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</div>
                    </td>
                    <td className="min-w-32 p-3">
                      <div className="font-medium">{o.supplierName ?? "—"}</div>
                      {o.fromSupplier && <div className="text-xs text-primary">{tr("Ta'minotchi yubordi")}</div>}
                    </td>
                    <td className="min-w-40 p-3">
                      {shown.map(it => <div key={it.id}>{it.productName} <span className="whitespace-nowrap text-muted-foreground">× {formatNumber(it.quantity)} {trv(it.unit)}</span></div>)}
                      {shown.length < o.items.length && <div className="text-xs text-muted-foreground">{tr("yana {0} ta mahsulot", o.items.length - shown.length)}</div>}
                      {o.notes && <div className="mt-1 max-w-56 break-words text-xs text-muted-foreground">{tr("Izoh: {0}", o.notes)}</div>}
                    </td>
                    <td className="whitespace-nowrap p-3 text-right font-bold">{formatMoney(o.totalAmount)}</td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{statusIcon(o.status)} {statusLabel(o.status)}</span>
                      {o.cancelReason && <div className="mt-1 max-w-48 break-words text-xs text-muted-foreground">{tr("Sabab: {0}", o.cancelReason)}</div>}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        {o.waybill && (
                          <Button size="sm" variant="outline" onClick={() => setWaybill(o)}>
                            <FileText className="h-4 w-4 mr-1" />{" "}{tr("Yuk xati № {0}", o.waybill.number)}
                          </Button>
                        )}
                        {o.status === "cancelled" && (
                          <Button size="sm" variant="outline" className="text-red-500 hover:text-red-500" onClick={() => setRemoving(o)}>
                            <Trash2 className="h-4 w-4 mr-1" />{" "}{tr("O'chirish")}
                          </Button>
                        )}
                        {canChangeStatus && o.status === "pending" && (<>
                          <Button size="sm" variant="outline" onClick={() => setConfirm({ order: o, status: "cancelled" })}>
                            <X className="h-4 w-4 mr-1" /> {o.fromSupplier ? tr("Rad etish") : tr("Bekor qilish")}
                          </Button>
                          <Button size="sm" onClick={() => (o.fromSupplier ? setAccepting(o) : setConfirm({ order: o, status: "received" }))}>
                            <CheckCircle2 className="h-4 w-4 mr-1" /> {o.fromSupplier ? tr("Ko'rib chiqish") : tr("Qabul qilish")}
                          </Button>
                        </>)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent></Card>
        <TablePagination {...pag} />
        </>
      )}

      <WaybillDialog
        open={!!waybill}
        order={waybill === "new" ? null : waybill}
        onClose={() => setWaybill(null)}
        suppliers={suppliers}
        products={products}
        onCreated={order => { setOrders(prev => [order, ...prev]); setWaybill(order); }}
      />

      {accepting && (
        <AcceptDialog
          key={accepting.id} order={accepting} orders={orders} products={products}
          onClose={() => setAccepting(null)}
          onAccepted={updated => {
            setOrders(prev => prev.map(o => (o.id === updated.id ? updated : o)));
            setAccepting(null);
          }}
        />
      )}

      <AlertDialog open={!!removing} onOpenChange={open => { if (!open && !updating) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Bekor qilingan buyurtma o'chirilsinmi?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr("{0}Buyurtma{1} butunlay o'chadi, qayta tiklab bo'lmaydi.", removing && `${formatId(removing.id)} — ${removing.supplierName ?? ""}, ${formatMoney(removing.totalAmount)}. `, removing?.waybill ? ` ${tr("va yuk xati № {0}", removing.waybill.number)}` : "")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updating}>{tr("Orqaga")}</AlertDialogCancel>
            <AlertDialogAction disabled={updating} onClick={e => { e.preventDefault(); handleDelete(); }}>
              {updating ? tr("O'chirilmoqda...") : tr("O'chirish")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirm} onOpenChange={open => { if (!open && !updating) { setConfirm(null); setReason(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.status === "received" ? tr("Buyurtma qabul qilinsinmi?") : tr("Buyurtma bekor qilinsinmi?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && `${formatId(confirm.order.id)} — ${confirm.order.supplierName ?? ""}, ${formatMoney(confirm.order.totalAmount)}. `}
              {confirm?.status === "received"
                ? tr("Mahsulotlar qoldig'i oshadi. Kelgan tovar buyurtmadagi narx bilan alohida partiya bo'ladi, ombordagi eski tovarning tan narxi o'zgarmaydi. Buni ortga qaytarib bo'lmaydi.")
                : tr("Qoldiq o'zgarmaydi. Bekor qilingan buyurtmani qayta tiklab bo'lmaydi.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirm?.status === "cancelled" && confirm.order.fromSupplier && (
            <Input aria-label={tr("Rad etish sababi")} placeholder={tr("Sababi (ta'minotchi ko'radi, ixtiyoriy)")} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updating}>{tr("Orqaga")}</AlertDialogCancel>
            <AlertDialogAction disabled={updating} onClick={e => { e.preventDefault(); handleStatus(); }}>
              {updating ? tr("Saqlanmoqda...") : confirm?.status === "received" ? tr("Qabul qilish") : tr("Bekor qilish")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

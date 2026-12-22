import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import {
  Warehouse, Search, Edit2, AlertTriangle, Package, Layers, DollarSign,
  Clock, X, Save,
} from "lucide-react";

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ").format(Math.round(n)) + " so'm";
}

function getToken(): string | null {
  try {
    const stored = localStorage.getItem("restoCrm_auth");
    if (stored) return JSON.parse(stored).token ?? null;
  } catch {}
  return null;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(init?.headers as Record<string, string> || {}) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (init?.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || await res.text());
  if (res.status === 204) return undefined as T;
  return res.json();
}

type InvItem = {
  id: number;
  name: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  costPrice: number;
  barcode: string | null;
  expiryDate: string | null;
  supplierId: number | null;
};

type FilterMode = "all" | "low" | "expiring" | "expired";

export default function RetailInventory() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [items, setItems] = useState<InvItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({ quantity: "", minQuantity: "", costPrice: "", expiryDate: "" });

  const loadItems = () => {
    if (!venueId) return;
    apiFetch<InvItem[]>(`/api/venues/${venueId}/inventory`)
      .then(setItems)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadItems(); }, [venueId]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const in7days = new Date(today);
  in7days.setDate(in7days.getDate() + 7);

  const stats = useMemo(() => {
    const totalItems = items.reduce((s, i) => s + i.quantity, 0);
    const categories = new Set(items.map(i => i.name.split(" ")[0]));
    const totalValue = items.reduce((s, i) => s + i.quantity * i.costPrice, 0);
    const lowStock = items.filter(i => i.quantity > 0 && i.quantity <= i.minQuantity);
    const expired = items.filter(i => i.expiryDate && new Date(i.expiryDate) < today);
    const expiringSoon = items.filter(i => {
      if (!i.expiryDate) return false;
      const d = new Date(i.expiryDate);
      return d >= today && d <= in7days;
    });
    return { totalItems, categoryCount: categories.size, totalValue, lowStock, expired, expiringSoon };
  }, [items]);

  const filtered = useMemo(() => {
    let list = items;
    if (filter === "low") list = stats.lowStock;
    else if (filter === "expired") list = stats.expired;
    else if (filter === "expiring") list = stats.expiringSoon;

    if (search) {
      const q = search.toLowerCase();
      list = list.filter(i => i.name.toLowerCase().includes(q) || (i.barcode && i.barcode.includes(search)));
    }
    return list;
  }, [items, search, filter, stats]);

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);

  const startEdit = (item: InvItem) => {
    setEditForm({
      quantity: String(item.quantity),
      minQuantity: String(item.minQuantity),
      costPrice: String(item.costPrice),
      expiryDate: item.expiryDate ?? "",
    });
    setEditingId(item.id);
  };

  const handleUpdate = async () => {
    if (!venueId || editingId === null) return;
    try {
      await apiFetch(`/api/venues/${venueId}/inventory/${editingId}`, {
        method: "PATCH",
        body: JSON.stringify({
          quantity: Number(editForm.quantity) || 0,
          minQuantity: Number(editForm.minQuantity) || 0,
          costPrice: Number(editForm.costPrice) || 0,
          expiryDate: editForm.expiryDate || null,
        }),
      });
      toast({ title: "Yangilandi" });
      setEditingId(null);
      loadItems();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const getExpiryStatus = (expiryDate: string | null) => {
    if (!expiryDate) return null;
    const d = new Date(expiryDate);
    if (d < today) return "expired";
    if (d <= in7days) return "expiring";
    return "ok";
  };

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <Warehouse className="h-6 w-6" /> Omborxona
      </h1>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <Package className="h-5 w-5 text-blue-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Mahsulotlar soni</p>
              <p className="text-xl font-bold">{stats.totalItems.toLocaleString()}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
              <Layers className="h-5 w-5 text-purple-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Mahsulot turlari</p>
              <p className="text-xl font-bold">{items.length}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center">
              <DollarSign className="h-5 w-5 text-green-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Umumiy qiymat</p>
              <p className="text-xl font-bold">{fmt(stats.totalValue)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-orange-500/10 flex items-center justify-center">
              <AlertTriangle className="h-5 w-5 text-orange-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Ogohlantirishlar</p>
              <p className="text-xl font-bold text-orange-500">
                {stats.lowStock.length + stats.expired.length + stats.expiringSoon.length}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Alerts */}
      {(stats.expired.length > 0 || stats.expiringSoon.length > 0 || stats.lowStock.length > 0) && (
        <div className="space-y-2">
          {stats.expired.length > 0 && (
            <Card className="border-red-500/50 bg-red-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-500" />
                <span className="text-sm font-medium text-red-500">
                  {stats.expired.length} ta mahsulotning yaroqlilik muddati o'tgan!
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-red-500 h-7"
                  onClick={() => { setFilter("expired"); resetPage(); }}>Ko'rish</Button>
              </CardContent>
            </Card>
          )}
          {stats.expiringSoon.length > 0 && (
            <Card className="border-yellow-500/50 bg-yellow-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <Clock className="h-4 w-4 text-yellow-600" />
                <span className="text-sm font-medium text-yellow-600">
                  {stats.expiringSoon.length} ta mahsulotning muddati 7 kun ichida tugaydi
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-yellow-600 h-7"
                  onClick={() => { setFilter("expiring"); resetPage(); }}>Ko'rish</Button>
              </CardContent>
            </Card>
          )}
          {stats.lowStock.length > 0 && (
            <Card className="border-orange-500/50 bg-orange-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-orange-500" />
                <span className="text-sm font-medium text-orange-500">
                  {stats.lowStock.length} ta mahsulot kam qolgan!
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-orange-500 h-7"
                  onClick={() => { setFilter("low"); resetPage(); }}>Ko'rish</Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Filter + Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex gap-1.5 overflow-x-auto">
          {([
            { key: "all" as const, label: "Barchasi", count: items.length },
            { key: "low" as const, label: "Kam qolgan", count: stats.lowStock.length },
            { key: "expiring" as const, label: "Muddati yaqin", count: stats.expiringSoon.length },
            { key: "expired" as const, label: "Muddati o'tgan", count: stats.expired.length },
          ]).map(f => (
            <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"}
              onClick={() => { setFilter(f.key); resetPage(); }}
              className={`shrink-0 ${filter === f.key ? "bg-[#fa6705] hover:bg-[#e05a00] text-white" : ""}`}>
              {f.label} {f.count > 0 && <Badge variant="secondary" className="ml-1 text-[10px]">{f.count}</Badge>}
            </Button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Nomi yoki barcode bo'yicha qidiring..."
            value={search}
            onChange={e => { setSearch(e.target.value); resetPage(); }}
            className="pl-10"
          />
        </div>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium">Nomi</th>
                  <th className="text-left p-3 font-medium">Birlik</th>
                  <th className="text-right p-3 font-medium">Miqdori</th>
                  <th className="text-right p-3 font-medium">Min.</th>
                  <th className="text-right p-3 font-medium">Tan narxi</th>
                  <th className="text-right p-3 font-medium">Qiymati</th>
                  <th className="text-left p-3 font-medium">Yaroqlilik</th>
                  <th className="text-right p-3 font-medium">Holat</th>
                  <th className="text-right p-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(item => {
                  const isEditing = editingId === item.id;
                  const isLow = item.quantity > 0 && item.quantity <= item.minQuantity;
                  const expiryStatus = getExpiryStatus(item.expiryDate);
                  const rowValue = item.quantity * item.costPrice;

                  if (isEditing) {
                    return (
                      <tr key={item.id} className="border-b bg-primary/5">
                        <td className="p-3 font-medium">{item.name}</td>
                        <td className="p-3">{item.unit}</td>
                        <td className="p-2"><Input type="number" value={editForm.quantity} onChange={e => setEditForm(f => ({ ...f, quantity: e.target.value }))} className="h-8 w-20 ml-auto text-right" /></td>
                        <td className="p-2"><Input type="number" value={editForm.minQuantity} onChange={e => setEditForm(f => ({ ...f, minQuantity: e.target.value }))} className="h-8 w-20 ml-auto text-right" /></td>
                        <td className="p-2"><Input type="number" value={editForm.costPrice} onChange={e => setEditForm(f => ({ ...f, costPrice: e.target.value }))} className="h-8 w-24 ml-auto text-right" /></td>
                        <td className="p-3 text-right text-muted-foreground">—</td>
                        <td className="p-2"><Input type="date" value={editForm.expiryDate} onChange={e => setEditForm(f => ({ ...f, expiryDate: e.target.value }))} className="h-8 w-36" /></td>
                        <td className="p-3"></td>
                        <td className="p-3 text-right">
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-green-600" onClick={handleUpdate}>
                              <Save className="h-3 w-3" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingId(null)}>
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={item.id} className={`border-b hover:bg-muted/30 ${isLow ? "bg-red-500/5" : expiryStatus === "expired" ? "bg-red-500/5" : expiryStatus === "expiring" ? "bg-yellow-500/5" : ""}`}>
                      <td className="p-3">
                        <div className="font-medium">{item.name}</div>
                        {item.barcode && <div className="text-xs text-muted-foreground">{item.barcode}</div>}
                      </td>
                      <td className="p-3">{item.unit}</td>
                      <td className={`p-3 text-right font-bold ${isLow ? "text-red-500" : ""}`}>
                        {item.quantity}
                      </td>
                      <td className="p-3 text-right text-muted-foreground">{item.minQuantity}</td>
                      <td className="p-3 text-right">{fmt(item.costPrice)}</td>
                      <td className="p-3 text-right font-medium">{fmt(rowValue)}</td>
                      <td className="p-3">
                        {item.expiryDate ? (
                          <span className={`text-xs font-medium ${expiryStatus === "expired" ? "text-red-500" : expiryStatus === "expiring" ? "text-yellow-600" : "text-green-600"}`}>
                            {new Date(item.expiryDate).toLocaleDateString("uz-UZ")}
                            {expiryStatus === "expired" && " (muddati o'tgan)"}
                            {expiryStatus === "expiring" && " (tez tugaydi)"}
                          </span>
                        ) : <span className="text-xs text-muted-foreground">—</span>}
                      </td>
                      <td className="p-3 text-right">
                        {isLow && <Badge variant="destructive" className="text-[10px] mr-1">Kam</Badge>}
                        {expiryStatus === "expired" && <Badge variant="destructive" className="text-[10px]">Muddati o'tgan</Badge>}
                        {expiryStatus === "expiring" && <Badge className="text-[10px] bg-yellow-500">Yaqin</Badge>}
                      </td>
                      <td className="p-3 text-right">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(item)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Mahsulot topilmadi</td></tr>
                )}
              </tbody>
              {filtered.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 bg-muted/30">
                    <td className="p-3 font-bold" colSpan={5}>Jami:</td>
                    <td className="p-3 text-right font-bold text-lg">{fmt(filtered.reduce((s, i) => s + i.quantity * i.costPrice, 0))}</td>
                    <td colSpan={3}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <TablePagination {...pag} />
        </CardContent>
      </Card>
    </div>
  );
}

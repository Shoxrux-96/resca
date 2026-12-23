import { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import {
  Warehouse, Search, AlertTriangle, Package, Layers, DollarSign, Clock,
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

async function apiFetch<T>(url: string): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || await res.text());
  return res.json();
}

type Product = {
  id: number;
  name: string;
  price: number;
  costPrice: number;
  category: string;
  barcode: string | null;
  stock: number | null;
  unit: string;
  packUnit: string | null;
  packSize: number;
  expiryDate: string | null;
  isAvailable: boolean;
};

type FilterMode = "all" | "low" | "expired" | "expiring";

export default function RetailInventory() {
  const { user } = useAuth();
  const venueId = user?.venueId;

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");

  useEffect(() => {
    if (!venueId) return;
    apiFetch<Product[]>(`/api/venues/${venueId}/products`)
      .then(setProducts)
      .finally(() => setLoading(false));
  }, [venueId]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const in7days = new Date(today);
  in7days.setDate(in7days.getDate() + 7);

  const getExpiryStatus = (d: string | null) => {
    if (!d) return null;
    const date = new Date(d);
    if (date < today) return "expired";
    if (date <= in7days) return "expiring";
    return "ok";
  };

  const stats = useMemo(() => {
    const totalItems = products.reduce((s, p) => s + (p.stock ?? 0), 0);
    const categories = new Set(products.map(p => p.category));
    const totalValue = products.reduce((s, p) => s + (p.stock ?? 0) * (p.costPrice || p.price), 0);
    const lowStock = products.filter(p => (p.stock ?? 0) > 0 && (p.stock ?? 0) <= 5);
    const outOfStock = products.filter(p => (p.stock ?? 0) === 0);
    const expired = products.filter(p => getExpiryStatus(p.expiryDate) === "expired");
    const expiringSoon = products.filter(p => getExpiryStatus(p.expiryDate) === "expiring");
    return { totalItems, categoryCount: categories.size, totalValue, lowStock, outOfStock, expired, expiringSoon };
  }, [products]);

  const filtered = useMemo(() => {
    let list = products;
    if (filter === "low") list = [...stats.lowStock, ...stats.outOfStock];
    else if (filter === "expired") list = stats.expired;
    else if (filter === "expiring") list = stats.expiringSoon;

    if (search) {
      const q = search.toLowerCase();
      list = list.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.includes(search))
      );
    }
    return list;
  }, [products, search, filter, stats]);

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);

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
              <p className="text-xs text-muted-foreground">Jami mahsulotlar</p>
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
              <p className="text-xs text-muted-foreground">Kategoriyalar</p>
              <p className="text-xl font-bold">{stats.categoryCount}</p>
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
              <p className="text-xs text-muted-foreground">Kam / tugagan</p>
              <p className="text-xl font-bold text-orange-500">
                {stats.lowStock.length + stats.outOfStock.length}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Alerts */}
      {(stats.outOfStock.length > 0 || stats.lowStock.length > 0 || stats.expired.length > 0 || stats.expiringSoon.length > 0) && (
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
          {stats.outOfStock.length > 0 && (
            <Card className="border-red-500/50 bg-red-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-500" />
                <span className="text-sm font-medium text-red-500">
                  {stats.outOfStock.length} ta mahsulot tugagan (stock = 0)
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-red-500 h-7"
                  onClick={() => { setFilter("low"); resetPage(); }}>Ko'rish</Button>
              </CardContent>
            </Card>
          )}
          {stats.lowStock.length > 0 && (
            <Card className="border-orange-500/50 bg-orange-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-orange-500" />
                <span className="text-sm font-medium text-orange-500">
                  {stats.lowStock.length} ta mahsulot kam qolgan (5 tadan kam)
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
        <div className="flex gap-1.5">
          {([
            { key: "all" as const, label: "Barchasi", count: products.length },
            { key: "low" as const, label: "Kam / tugagan", count: stats.lowStock.length + stats.outOfStock.length },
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
            placeholder="Nomi, kategoriya yoki barcode..."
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
                  <th className="text-left p-3 font-medium">Kategoriya</th>
                  <th className="text-right p-3 font-medium">Miqdori</th>
                  <th className="text-left p-3 font-medium">Birlik</th>
                  <th className="text-left p-3 font-medium">Muddat</th>
                  <th className="text-right p-3 font-medium">Qiymati</th>
                  <th className="text-right p-3 font-medium">Holat</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(p => {
                  const qty = p.stock ?? 0;
                  const unitPrice = p.costPrice || p.price;
                  const value = qty * unitPrice;
                  const isOut = qty === 0;
                  const isLow = qty > 0 && qty <= 5;
                  const expiry = getExpiryStatus(p.expiryDate);

                  return (
                    <tr key={p.id} className={`border-b hover:bg-muted/30 ${isOut ? "bg-red-500/5" : isLow ? "bg-orange-500/5" : expiry === "expired" ? "bg-red-500/5" : expiry === "expiring" ? "bg-yellow-500/5" : ""}`}>
                      <td className="p-3">
                        <div className="font-medium">{p.name}</div>
                        {p.barcode && <div className="text-xs text-muted-foreground">{p.barcode}</div>}
                      </td>
                      <td className="p-3">
                        <Badge variant="outline" className="text-xs">{p.category}</Badge>
                      </td>
                      <td className={`p-3 text-right font-bold ${isOut ? "text-red-500" : isLow ? "text-orange-500" : ""}`}>
                        {qty}
                      </td>
                      <td className="p-3 text-xs">
                        {p.packUnit ? `${p.packSize} ${p.packUnit} × ${p.unit}` : p.unit}
                      </td>
                      <td className="p-3">
                        {p.expiryDate ? (
                          <span className={`text-xs font-medium ${expiry === "expired" ? "text-red-500" : expiry === "expiring" ? "text-yellow-600" : "text-green-600"}`}>
                            {new Date(p.expiryDate).toLocaleDateString("uz-UZ")}
                          </span>
                        ) : <span className="text-xs text-muted-foreground">—</span>}
                      </td>
                      <td className="p-3 text-right font-medium">{fmt(value)}</td>
                      <td className="p-3 text-right">
                        {isOut && <Badge variant="destructive" className="text-[10px]">Tugagan</Badge>}
                        {isLow && <Badge className="text-[10px] bg-orange-500">Kam</Badge>}
                        {expiry === "expired" && <Badge variant="destructive" className="text-[10px] ml-1">Muddati o'tgan</Badge>}
                        {expiry === "expiring" && <Badge className="text-[10px] bg-yellow-500 ml-1">Yaqin</Badge>}
                        {!isOut && !isLow && !expiry && <Badge variant="outline" className="text-[10px] text-green-600 border-green-600">Yetarli</Badge>}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Mahsulot topilmadi</td></tr>
                )}
              </tbody>
              {filtered.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 bg-muted/30">
                    <td className="p-3 font-bold" colSpan={5}>Jami ombor qiymati:</td>
                    <td className="p-3 text-right font-bold text-lg">{fmt(filtered.reduce((s, p) => s + (p.stock ?? 0) * (p.costPrice || p.price), 0))}</td>
                    <td></td>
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

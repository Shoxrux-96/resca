import { LOW_STOCK_LIMIT, splitPacks, stockText } from "@/lib/stock";
import { Money } from "@/components/money";
import { exactSum, formatMoney, formatNumber } from "@/lib/money";
import { useLive } from "@/lib/live";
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
import { apiFetch } from "@/lib/api";
import { BatchesDialog } from "./batches-dialog";
import { tr, trv } from "@/lib/i18n";

const fmt = formatMoney;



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
  packPrice: number | null;
  isScale: boolean;
  expiryDate: string | null;
  isAvailable: boolean;
  batchCount: number;
  stockCost: number | null;
  stockCostExact: string | null;
};

type FilterMode = "all" | "low" | "expired" | "expiring";

export default function RetailInventory() {
  const { user } = useAuth();
  const venueId = user?.venueId;

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [catFilter, setCatFilter] = useState("");
  const [batchesOf, setBatchesOf] = useState<Product | null>(null);

  const live = useLive();
  useEffect(() => {
    if (!venueId) return;
    apiFetch<Product[]>(`/api/venues/${venueId}/products`)
      .then(setProducts)
      .finally(() => setLoading(false));
  }, [venueId, live]);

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
    // Tarozida sotiladigan mahsulotlar (kg) donali qoldiqqa qo'shilmaydi
    const totalItems = exactSum(products.map(p => (p.isScale ? 0 : p.stock ?? 0)));
    const categories = new Set(products.map(p => p.category));
    const totalValue = exactSum(products.map(p => [p.stock ?? 0, p.price]));
    const lowStock = products.filter(p => (p.stock ?? 0) > 0 && (p.stock ?? 0) <= LOW_STOCK_LIMIT);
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

    if (catFilter) list = list.filter(p => p.category === catFilter);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.includes(search))
      );
    }
    return list;
  }, [products, search, filter, catFilter, stats]);

  const usedCategories = useMemo(() => [...new Set(products.map(p => p.category))].sort(), [products]);

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <Warehouse className="h-6 w-6" />{" "}{tr("Omborxona")}
      </h1>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.8fr_1fr] gap-3">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Package className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Jami mahsulotlar")}</p>
              <Money value={stats.totalItems} unit="" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
              <Layers className="h-5 w-5 text-purple-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Kategoriyalar")}</p>
              <p className="text-xl font-bold">{stats.categoryCount}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center">
              <DollarSign className="h-5 w-5 text-green-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Umumiy qiymat")}</p>
              <Money value={stats.totalValue} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Kam / tugagan")}</p>
              <p className="text-xl font-bold text-amber-500">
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
                  {tr("{0} ta mahsulotning yaroqlilik muddati o'tgan!", stats.expired.length)}
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-red-500 h-7"
                  onClick={() => { setFilter("expired"); resetPage(); }}>{tr("Ko'rish")}</Button>
              </CardContent>
            </Card>
          )}
          {stats.expiringSoon.length > 0 && (
            <Card className="border-yellow-500/50 bg-yellow-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <Clock className="h-4 w-4 text-yellow-600" />
                <span className="text-sm font-medium text-yellow-600">
                  {tr("{0} ta mahsulotning muddati 7 kun ichida tugaydi", stats.expiringSoon.length)}
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-yellow-600 h-7"
                  onClick={() => { setFilter("expiring"); resetPage(); }}>{tr("Ko'rish")}</Button>
              </CardContent>
            </Card>
          )}
          {stats.outOfStock.length > 0 && (
            <Card className="border-red-500/50 bg-red-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-500" />
                <span className="text-sm font-medium text-red-500">
                  {tr("{0} ta mahsulot tugagan (stock = 0)", stats.outOfStock.length)}
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-red-500 h-7"
                  onClick={() => { setFilter("low"); resetPage(); }}>{tr("Ko'rish")}</Button>
              </CardContent>
            </Card>
          )}
          {stats.lowStock.length > 0 && (
            <Card className="border-amber-500/50 bg-amber-500/5">
              <CardContent className="py-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <span className="text-sm font-medium text-amber-500">
                  {tr("{0} ta mahsulot kam qolgan ({1} va undan kam)", stats.lowStock.length, LOW_STOCK_LIMIT)}
                </span>
                <Button size="sm" variant="ghost" className="ml-auto text-amber-500 h-7"
                  onClick={() => { setFilter("low"); resetPage(); }}>{tr("Ko'rish")}</Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Filter + Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex gap-1.5">
          {([
            { key: "all" as const, label: tr("Barchasi"), count: products.length },
            { key: "low" as const, label: tr("Kam / tugagan"), count: stats.lowStock.length + stats.outOfStock.length },
            { key: "expiring" as const, label: tr("Muddati yaqin"), count: stats.expiringSoon.length },
            { key: "expired" as const, label: tr("Muddati o'tgan"), count: stats.expired.length },
          ]).map(f => (
            <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"}
              onClick={() => { setFilter(f.key); resetPage(); }}
              className={`shrink-0 ${filter === f.key ? "bg-primary hover:bg-primary/90 text-primary-foreground" : ""}`}>
              {f.label} {f.count > 0 && <Badge variant="secondary" className="ml-1 text-[10px]">{f.count}</Badge>}
            </Button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={tr("Nomi, kategoriya yoki barcode...")}
            value={search}
            onChange={e => { setSearch(e.target.value); resetPage(); }}
            className="pl-10"
          />
        </div>
        <select
          value={catFilter}
          onChange={e => { setCatFilter(e.target.value); resetPage(); }}
          className="h-9 rounded-md border border-input bg-input px-3 text-sm min-w-[180px]"
        >
          <option value="">{tr("Barcha kategoriyalar")}</option>
          {usedCategories.map(c => <option key={c} value={c}>{trv(c)}</option>)}
        </select>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium">{tr("Nomi")}</th>
                  <th className="text-left p-3 font-medium">{tr("Kategoriya")}</th>
                  <th className="text-right p-3 font-medium">{tr("Qadoq")}</th>
                  <th className="text-right p-3 font-medium">{tr("Birlik miqdori")}</th>
                  <th className="text-left p-3 font-medium">{tr("Muddat")}</th>
                  <th className="text-right p-3 font-medium">{tr("Partiyalar")}</th>
                  <th className="text-right p-3 font-medium">{tr("Qiymati")}</th>
                  <th className="text-right p-3 font-medium">{tr("Holat")}</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(p => {
                  const unitQty = p.stock ?? 0;
                  const packs = splitPacks(p);
                  const value = exactSum([[unitQty, p.price]]);
                  const isOut = unitQty === 0;
                  const isLow = unitQty > 0 && unitQty <= LOW_STOCK_LIMIT; // yuqoridagi karta va ogohlantirishlar bilan bir xil qoida
                  const expiry = getExpiryStatus(p.expiryDate);

                  return (
                    <tr key={p.id} className={`border-b hover:bg-muted/30 ${isOut ? "bg-red-500/5" : isLow ? "bg-amber-500/5" : expiry === "expired" ? "bg-red-500/5" : expiry === "expiring" ? "bg-yellow-500/5" : ""}`}>
                      <td className="p-3">
                        <div className="font-medium">{p.name}</div>
                        {p.barcode && <div className="text-xs text-muted-foreground">{p.barcode}</div>}
                      </td>
                      <td className="p-3">
                        <Badge variant="outline" className="text-xs">{trv(p.category)}</Badge>
                      </td>
                      <td className={`p-3 text-right font-bold ${isOut ? "text-red-500" : isLow ? "text-amber-500" : ""}`}>
                        {stockText(p)}
                      </td>
                      <td className="p-3 text-right">
                        {packs ? (
                          <div>
                            <span className="font-bold">{formatNumber(unitQty)}</span>
                            <span className="text-xs text-muted-foreground ml-1">{trv(p.unit)}</span>
                            <div className="text-[10px] text-muted-foreground">1 {trv(p.packUnit)} = {formatNumber(p.packSize)} {trv(p.unit)}</div>
                          </div>
                        ) : (
                          <span className="font-medium">{formatNumber(unitQty)} <span className="text-xs text-muted-foreground">{trv(p.unit)}{p.isScale ? " ⚖" : ""}</span></span>
                        )}
                      </td>
                      <td className="p-3">
                        {p.expiryDate ? (
                          <span className={`text-xs font-medium ${expiry === "expired" ? "text-red-500" : expiry === "expiring" ? "text-yellow-600" : "text-green-600"}`}>
                            {new Date(p.expiryDate).toLocaleDateString("uz-UZ")}
                          </span>
                        ) : <span className="text-xs text-muted-foreground">—</span>}
                      </td>
                      <td className="p-3 text-right">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setBatchesOf(p)}>
                          <Layers className="mr-1 h-3.5 w-3.5" />{" "}{tr("{0} ta", p.batchCount)}
                        </Button>
                      </td>
                      <td className="p-3 text-right font-medium">
                        {fmt(value)}
                        {p.stockCost != null && <div className="text-xs font-normal text-muted-foreground">{tr("tan narxda {0}", fmt(p.stockCostExact ?? p.stockCost))}</div>}
                      </td>
                      <td className="p-3 text-right">
                        {isOut && <Badge variant="destructive" className="text-[10px]">{tr("Tugagan")}</Badge>}
                        {isLow && <Badge className="text-[10px] bg-primary">{tr("Kam")}</Badge>}
                        {expiry === "expired" && <Badge variant="destructive" className="text-[10px] ml-1">{tr("Muddati o'tgan")}</Badge>}
                        {expiry === "expiring" && <Badge className="text-[10px] bg-yellow-500 ml-1">{tr("Yaqin")}</Badge>}
                        {!isOut && !isLow && expiry !== "expired" && <Badge variant="outline" className="text-[10px] text-green-600 border-green-600">{tr("Yetarli")}</Badge>}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">{tr("Mahsulot topilmadi")}</td></tr>
                )}
              </tbody>
              {filtered.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 bg-muted/30">
                    <td className="p-3 font-bold" colSpan={6}>{tr("Jami ombor qiymati:")}</td>
                    <td className="p-3 text-right font-bold text-lg">{fmt(exactSum(filtered.map(p => [p.stock ?? 0, p.price])))}
                      <div className="text-xs font-normal text-muted-foreground">{tr("tan narxda")}{" "}{fmt(exactSum(filtered.map(p => p.stockCostExact ?? p.stockCost ?? 0)))}</div>
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <TablePagination {...pag} />
        </CardContent>
      </Card>

      <BatchesDialog product={batchesOf} onClose={() => setBatchesOf(null)} />
    </div>
  );
}

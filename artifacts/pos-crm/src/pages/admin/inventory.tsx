import { formatNumber } from "@/lib/money";
import { useState, useMemo } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Plus, Search, Package, AlertTriangle, ArrowDownCircle, ArrowUpCircle, Trash2, Pencil, LayoutGrid, List,
} from "lucide-react";
import { ProductPhoto } from "@/components/product-photo";
import { CafeProductDialog, type Product, type Target } from "@/components/cafe-product-dialog";
import { getListProductsQueryKey, useListProducts } from "@workspace/api-client-react";
import { stockCategory, type InvItem } from "@/lib/cafe-catalog";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { tr, trv } from "@/lib/i18n";

/* ── Types ── */
type InvTransaction = {
  id: number; venueId: number; itemId: number | null; itemName: string | null;
  type: "in" | "out"; quantity: number; note: string | null;
  createdBy: number | null; createdByName: string | null; createdAt: string;
};
type InvAlert = { id: number; name: string; unit: string; quantity: number; minQuantity: number };

const fmt = formatNumber;

/* ── Tab type ── */
type Tab = "in" | "out";

export default function AdminInventory() {
  const { user, token } = useAuth();
  const venueId = user?.venueId ?? 0;
  const qc = useQueryClient();
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>("in");
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterPrice, setFilterPrice] = useState<"all" | "low" | "mid" | "high">("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [target, setTarget] = useState<Target | null>(null);
  const [txModal, setTxModal] = useState(false);

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  // --- Queries ---
  const { data: items = [], isLoading } = useQuery<InvItem[]>({
    queryKey: ["inventory", venueId],
    enabled: !!venueId && !!token,
    refetchInterval: 60_000,
    queryFn: async () => {
      const r = await fetch(`/api/venues/${venueId}/inventory`, { headers });
      if (!r.ok) throw new Error(tr("Failed"));
      return r.json();
    },
  });

  const { data: transactions = [] } = useQuery<InvTransaction[]>({
    queryKey: ["inventory-tx", venueId],
    enabled: !!venueId && !!token,
    refetchInterval: 60_000,
    queryFn: async () => {
      const r = await fetch(`/api/venues/${venueId}/inventory/transactions`, { headers });
      if (!r.ok) throw new Error(tr("Failed"));
      return r.json();
    },
  });

  const { data: alerts = [] } = useQuery<InvAlert[]>({
    queryKey: ["inventory-alerts", venueId],
    enabled: !!venueId && !!token,
    refetchInterval: 60_000,
    queryFn: async () => {
      const r = await fetch(`/api/venues/${venueId}/inventory/alerts`, { headers });
      if (!r.ok) throw new Error(tr("Failed"));
      return r.json();
    },
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["inventory", venueId] });
    qc.invalidateQueries({ queryKey: ["inventory-tx", venueId] });
    qc.invalidateQueries({ queryKey: ["inventory-alerts", venueId] });
    qc.invalidateQueries({ queryKey: ["product-expenses", venueId] });
    qc.invalidateQueries({ queryKey: ["finance-summary", venueId] });
    qc.invalidateQueries({ queryKey: ["finance-chart", venueId] });
  };

  const products = (useListProducts(venueId, { query: { enabled: !!venueId, queryKey: getListProductsQueryKey(venueId) } }).data ?? []) as Product[];

  const deleteItem = useMutation({
    mutationFn: async (itemId: number) => {
      await fetch(`/api/venues/${venueId}/inventory/${itemId}`, { method: "DELETE", headers });
    },
    onSuccess: () => { invalidateAll(); qc.invalidateQueries({ queryKey: getListProductsQueryKey(venueId) }); toast({ title: tr("O'chirildi") }); },
  });

  // --- Transaction ---
  const [txForm, setTxForm] = useState({ itemId: "", quantity: "", note: "" });

  const createTx = useMutation({
    mutationFn: async (data: any) => {
      const r = await fetch(`/api/venues/${venueId}/inventory/transaction`, { method: "POST", headers, body: JSON.stringify(data) });
      if (!r.ok) { const b = await r.json().catch(() => null); throw new Error(b?.detail ?? tr("Xatolik")); }
      return r.json();
    },
    onSuccess: () => { invalidateAll(); setTxModal(false); toast({ title: tab === "in" ? tr("Kirim qilindi") : tr("Chiqim qilindi") }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });

  // --- Filtered items for search ---
  const filtered = useMemo(() => {
    let result = items;
    // Text search (name)
    const q = search.toLowerCase().trim();
    if (q) {
      result = result.filter((i) => i.name.toLowerCase().includes(q) || !!i.barcode?.includes(q));
    }
    // Category filter
    if (filterCategory !== "all") {
      result = result.filter((i) => i.category === filterCategory);
    }
    // Price filter (cost price ranges)
    if (filterPrice === "low") {
      result = result.filter((i) => i.costPrice <= 10000);
    } else if (filterPrice === "mid") {
      result = result.filter((i) => i.costPrice > 10000 && i.costPrice <= 50000);
    } else if (filterPrice === "high") {
      result = result.filter((i) => i.costPrice > 50000);
    }
    return result;
  }, [items, search, filterCategory, filterPrice]);

  const { paginated: paginatedFiltered, resetPage, ...pag } = useTablePagination(filtered);

  const activeCategories = useMemo(() => {
    const cats = new Set(items.map((i) => i.category));
    return Array.from(cats).sort();
  }, [items]);

  const openEditItem = (item: InvItem) => setTarget({ item, product: item.itemType === "direct" ? products.find((p) => p.name === item.name) : undefined });
  /** Tayyor mahsulotning rasmi menyuda turadi */
  const photoOf = (item: InvItem) => (item.itemType === "direct" && products.find((p) => p.name === item.name)?.imageUrl) || item.imageUrl;

  const handleCreateTx = () => {
    if (!txForm.itemId || !txForm.quantity) { toast({ title: tr("Mahsulot va miqdorni tanlang"), variant: "destructive" }); return; }
    createTx.mutate({ itemId: Number(txForm.itemId), type: tab, quantity: parseFloat(txForm.quantity), note: txForm.note || undefined });
  };

  const openTxModal = (type: Tab) => {
    setTab(type);
    setTxForm({ itemId: "", quantity: "", note: "" });
    setTxModal(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">{tr("Omborxona")}</h1>
          <p className="text-muted-foreground text-sm mt-1">{tr("{0} ta mahsulot", items.length)}</p>
        </div>
        <div className="flex gap-2 shrink-0 flex-wrap justify-end">
          <Button variant="outline" size="sm" className="border-border" onClick={() => openTxModal("in")}>
            <ArrowDownCircle className="h-4 w-4 sm:mr-1.5 text-green-500" />
            <span className="hidden sm:inline">{tr("Kirim")}</span>
          </Button>
          <Button variant="outline" size="sm" className="border-border" onClick={() => openTxModal("out")}>
            <ArrowUpCircle className="h-4 w-4 sm:mr-1.5 text-red-500" />
            <span className="hidden sm:inline">{tr("Chiqim")}</span>
          </Button>
          <Button size="sm" className="bg-primary hover:bg-primary/90" onClick={() => setTarget({ kind: "raw" })}>
            <Plus className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">{tr("Mahsulot")}</span>
          </Button>
        </div>
      </div>

      {/* Alerts */}
      {alerts.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="h-4 w-4 text-red-500" />
            <span className="font-semibold text-red-500 text-sm">{tr("Ogohlantirish: {0} ta mahsulot kam qoldi", alerts.length)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {alerts.map((a) => (
              <Badge key={a.id} variant="outline" className="border-red-500/40 text-red-400 text-xs">
                {tr("{0}: {1} {2} (min: {3})", a.name, fmt(a.quantity), trv(a.unit), fmt(a.minQuantity))}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <button
          onClick={() => setTab("in")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === "in" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          <ArrowDownCircle className="h-4 w-4 inline mr-1.5" />{tr("Kirim")}
        </button>
        <button
          onClick={() => setTab("out")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === "out" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          <ArrowUpCircle className="h-4 w-4 inline mr-1.5" />{tr("Chiqim (Qoldiq)")}
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); resetPage(); }}
            placeholder={tr("Mahsulot nomini izlash...")}
            className="pl-10 bg-input border-input"
          />
        </div>
        <div className="flex gap-2">
          <Select value={filterCategory} onValueChange={setFilterCategory}>
            <SelectTrigger className="flex-1 sm:w-[160px] sm:flex-none bg-input border-input text-sm">
              <SelectValue placeholder={tr("Kategoriya")} />
            </SelectTrigger>
            <SelectContent className="bg-card border-border !max-h-60" position="popper" sideOffset={4}>
              <SelectItem value="all">{tr("Barcha kategoriya")}</SelectItem>
              {activeCategories.map((c) => {
                return <SelectItem key={c} value={c}>{stockCategory(c)}</SelectItem>;
              })}
            </SelectContent>
          </Select>
          <Select value={filterPrice} onValueChange={(v) => setFilterPrice(v as any)}>
            <SelectTrigger className="flex-1 sm:w-[150px] sm:flex-none bg-input border-input text-sm">
              <SelectValue placeholder={tr("Narx")} />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="all">{tr("Barcha narx")}</SelectItem>
              <SelectItem value="low">≤ 10,000</SelectItem>
              <SelectItem value="mid">10,000 — 50,000</SelectItem>
              <SelectItem value="high">&gt; 50,000</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Active filters */}
      {(filterCategory !== "all" || filterPrice !== "all" || search) && (
        <div className="flex items-center gap-2 flex-wrap">
          {search && (
            <Badge variant="outline" className="text-xs gap-1">
              {tr("Izlash: \"{0}\"", search)}
              <button onClick={() => setSearch("")} className="ml-1 hover:text-red-400">×</button>
            </Badge>
          )}
          {filterCategory !== "all" && (
            <Badge variant="outline" className="text-xs gap-1 capitalize">
              {stockCategory(filterCategory)}
              <button onClick={() => setFilterCategory("all")} className="ml-1 hover:text-red-400">×</button>
            </Badge>
          )}
          {filterPrice !== "all" && (
            <Badge variant="outline" className="text-xs gap-1">
              {tr("Narx: {0}", filterPrice === "low" ? "≤ 10K" : filterPrice === "mid" ? "10K-50K" : "> 50K")}
              <button onClick={() => setFilterPrice("all")} className="ml-1 hover:text-red-400">×</button>
            </Badge>
          )}
          <button
            onClick={() => { setSearch(""); setFilterCategory("all"); setFilterPrice("all"); }}
            className="text-xs text-primary hover:underline"
          >
            {tr("Tozalash")}
          </button>
          <span className="text-xs text-muted-foreground ml-auto">{tr("{0} ta natija", filtered.length)}</span>
        </div>
      )}

      {/* Tab: Kirim — mahsulotlar */}
      {tab === "in" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-foreground text-sm">{tr("Ombordagi mahsulotlar")}</h2>
            <div className="flex gap-1 bg-muted rounded-md p-0.5">
              <button onClick={() => setViewMode("grid")} className={`p-1.5 rounded transition-colors ${viewMode === "grid" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => setViewMode("list")} className={`p-1.5 rounded transition-colors ${viewMode === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          {isLoading ? (
            <p className="text-muted-foreground text-center py-10">{tr("Yuklanmoqda...")}</p>
          ) : filtered.length === 0 ? (
            <div className="border border-dashed border-border rounded-xl p-10 text-center text-muted-foreground">
              <Package className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium">{tr("Mahsulot topilmadi")}</p>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {paginatedFiltered.map((item) => {
                const isLow = item.minQuantity > 0 && item.quantity <= item.minQuantity;
                return (
                  <div key={item.id} className={`group relative bg-card border rounded-xl overflow-hidden transition-all hover:border-border hover:shadow-lg ${isLow ? "border-red-500/30" : "border-border"}`}>
                    <div className="relative h-28 bg-muted flex items-center justify-center overflow-hidden">
                      <ProductPhoto url={photoOf(item)} category={item.category} cafe alt={item.name} />
                      {isLow && (
                        <div className="absolute top-1.5 left-1.5">
                          <AlertTriangle className="h-4 w-4 text-red-500" />
                        </div>
                      )}
                      <div className="absolute top-1.5 right-1.5">
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-medium ${item.itemType === "direct" ? "bg-blue-500 text-white" : "bg-green-500 text-white"}`}>
                          {item.itemType === "direct" ? tr("Tayyor") : tr("Masalliq")}
                        </span>
                      </div>
                      {/* Hover actions */}
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                        <button onClick={() => openEditItem(item)} className="p-2 bg-primary rounded-lg text-primary-foreground hover:bg-primary/90">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => { if (confirm(tr("\"{0}\" o'chirilsinmi?", item.name))) deleteItem.mutate(item.id); }} className="p-2 bg-red-600 rounded-lg text-white hover:bg-red-700">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="p-2.5">
                      <p className="font-semibold text-foreground text-xs leading-tight line-clamp-2">{item.name}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">{stockCategory(item.category)}</p>
                      <div className="flex items-end justify-between mt-1.5">
                        <span className={`text-sm font-bold ${isLow ? "text-red-500" : "text-foreground"}`}>{fmt(item.quantity)} <span className="text-[10px] font-normal text-muted-foreground">{trv(item.unit)}</span></span>
                        <span className="text-[10px] text-muted-foreground">{tr("{0} so'm", fmt(item.sellPrice))}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {paginatedFiltered.map((item) => {
                const isLow = item.minQuantity > 0 && item.quantity <= item.minQuantity;
                return (
                  <div key={item.id} className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${isLow ? "bg-red-500/5 border-red-500/20" : "bg-card border-border hover:border-border"}`}>
                    <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0 overflow-hidden">
                      <ProductPhoto url={photoOf(item)} category={item.category} cafe alt={item.name} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-medium text-foreground text-sm truncate">{item.name}</p>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-medium shrink-0 ${item.itemType === "direct" ? "bg-blue-500/10 text-blue-400" : "bg-green-500/10 text-green-400"}`}>
                          {item.itemType === "direct" ? tr("Tayyor") : tr("Masalliq")}
                        </span>
                        {isLow && <AlertTriangle className="h-3 w-3 text-red-500 shrink-0" />}
                      </div>
                      <p className="text-xs text-muted-foreground">{stockCategory(item.category)} · {trv(item.unit)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-sm font-bold ${isLow ? "text-red-500" : "text-foreground"}`}>{fmt(item.quantity)} <span className="text-xs font-normal text-muted-foreground">{trv(item.unit)}</span></p>
                      <p className="text-[10px] text-muted-foreground">{tr("{0} so'm", fmt(item.sellPrice))}</p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground hover:bg-accent" onClick={() => openEditItem(item)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-red-500 hover:bg-red-500/10" onClick={() => { if (confirm(tr("\"{0}\" o'chirilsinmi?", item.name))) deleteItem.mutate(item.id); }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <TablePagination {...pag} />

          {/* Recent in transactions */}
          {transactions.filter((t) => t.type === "in").length > 0 && (
            <div className="mt-6">
              <h3 className="font-semibold text-foreground text-sm mb-2">{tr("So'nggi kirimlar")}</h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {transactions.filter((t) => t.type === "in").slice(0, 20).map((tx) => (
                  <div key={tx.id} className="flex items-center gap-3 bg-card border border-border rounded-lg px-3 py-2 text-sm">
                    <ArrowDownCircle className="h-4 w-4 text-green-500 shrink-0" />
                    <span className="font-medium text-foreground">{tx.itemName}</span>
                    <span className="text-green-500 font-semibold">+{fmt(tx.quantity)}</span>
                    {tx.note && <span className="text-muted-foreground text-xs truncate">— {tx.note}</span>}
                    <span className="ml-auto text-xs text-muted-foreground">{new Date(tx.createdAt).toLocaleDateString("uz-UZ")}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Chiqim — qoldiqlar */}
      {tab === "out" && (
        <div className="space-y-3">
          <h2 className="font-semibold text-foreground text-sm">{tr("Ombor qoldiqlari (Real vaqt)")}</h2>
          {filtered.length === 0 ? (
            <div className="border border-dashed border-border rounded-xl p-10 text-center text-muted-foreground">
              <Package className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium">{tr("Mahsulot topilmadi")}</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm min-w-[500px]">
                <thead className="bg-muted/40">
                  <tr className="text-left text-muted-foreground">
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium">{tr("Nomi")}</th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium hidden sm:table-cell">{tr("Kategoriya")}</th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium">{tr("Qoldiq")}</th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium hidden sm:table-cell">{tr("Birlik")}</th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium hidden md:table-cell">{tr("Min. miqdor")}</th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium">{tr("Holat")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedFiltered.map((item) => {
                    const isLow = item.minQuantity > 0 && item.quantity <= item.minQuantity;
                    const isEmpty = item.quantity <= 0;
                    return (
                      <tr key={item.id} className={`${isEmpty ? "bg-red-500/10" : isLow ? "bg-amber-500/5" : "hover:bg-muted/30"} transition-colors`}>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium text-foreground">
                          <div>{item.name}</div>
                          <span className="text-xs text-muted-foreground sm:hidden capitalize">{stockCategory(item.category)} · {trv(item.unit)}</span>
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-muted-foreground capitalize hidden sm:table-cell">{stockCategory(item.category)}</td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3">
                          <span className={`font-bold text-base sm:text-lg ${isEmpty ? "text-red-500" : isLow ? "text-amber-500" : "text-green-500"}`}>
                            {fmt(item.quantity)}
                          </span>
                          <span className="text-xs text-muted-foreground ml-1 sm:hidden">{trv(item.unit)}</span>
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-muted-foreground hidden sm:table-cell">{trv(item.unit)}</td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-muted-foreground hidden md:table-cell">{fmt(item.minQuantity)}</td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3">
                          {isEmpty ? (
                            <Badge className="bg-red-500/20 text-red-500 border-red-500/30 text-[10px] sm:text-xs">{tr("Tugagan")}</Badge>
                          ) : isLow ? (
                            <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/30 text-[10px] sm:text-xs">{tr("Kam")}</Badge>
                          ) : (
                            <Badge className="bg-green-500/20 text-green-500 border-green-500/30 text-[10px] sm:text-xs">{tr("Yetarli")}</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <TablePagination {...pag} />

          {/* Recent out transactions */}
          {transactions.filter((t) => t.type === "out").length > 0 && (
            <div className="mt-6">
              <h3 className="font-semibold text-foreground text-sm mb-2">{tr("So'nggi chiqimlar")}</h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {transactions.filter((t) => t.type === "out").slice(0, 20).map((tx) => (
                  <div key={tx.id} className="flex items-center gap-3 bg-card border border-border rounded-lg px-3 py-2 text-sm">
                    <ArrowUpCircle className="h-4 w-4 text-red-500 shrink-0" />
                    <span className="font-medium text-foreground">{tx.itemName}</span>
                    <span className="text-red-500 font-semibold">-{fmt(tx.quantity)}</span>
                    {tx.note && <span className="text-muted-foreground text-xs truncate">— {tx.note}</span>}
                    <span className="ml-auto text-xs text-muted-foreground">{new Date(tx.createdAt).toLocaleDateString("uz-UZ")}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {target && <CafeProductDialog key={`${target.product?.id}-${target.item?.id}`} target={target} products={products} items={items} onOpen={setTarget} onClose={() => setTarget(null)} />}

      {/* === Transaction Modal === */}
      <Dialog open={txModal} onOpenChange={setTxModal}>
        <DialogContent className="bg-card border-border text-foreground max-w-sm">
          <DialogHeader>
            <DialogTitle>{tab === "in" ? tr("Kirim qilish") : tr("Chiqim qilish")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>{tr("Mahsulot *")}</Label>
              <Select value={txForm.itemId} onValueChange={(v) => setTxForm((f) => ({ ...f, itemId: v }))}>
                <SelectTrigger className="mt-1 bg-input border-input"><SelectValue placeholder={tr("Tanlang")} /></SelectTrigger>
                <SelectContent className="bg-card border-border max-h-60">
                  {items.map((i) => (
                    <SelectItem key={i.id} value={String(i.id)}>
                      {i.name} ({fmt(i.quantity)} {trv(i.unit)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>{tr("Miqdor *")}</Label>
              <Input type="number" value={txForm.quantity} onChange={(e) => setTxForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="0" className="mt-1 bg-input border-input" />
            </div>
            <div>
              <Label>{tr("Izoh (ixtiyoriy)")}</Label>
              <Input value={txForm.note} onChange={(e) => setTxForm((f) => ({ ...f, note: e.target.value }))} placeholder={tr("Masalan: Bozordan olib kelindi")} className="mt-1 bg-input border-input" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTxModal(false)}>{tr("Bekor")}</Button>
            <Button onClick={handleCreateTx} disabled={createTx.isPending} variant={tab === "in" ? "success" : "destructive"}>
              {createTx.isPending ? "..." : tab === "in" ? tr("Kirim") : tr("Chiqim")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

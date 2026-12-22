import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  TrendingUp, TrendingDown, Search, ArrowRight, Calendar, Package,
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

type Product = { id: number; name: string; price: number; category: string };
type PriceChange = {
  id: number;
  productId: number;
  oldPrice: number;
  newPrice: number;
  changedBy: string | null;
  changedAt: string;
};

export default function PriceHistory() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<string>("all");
  const [history, setHistory] = useState<PriceChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!venueId) return;
    apiFetch<Product[]>(`/api/venues/${venueId}/products`)
      .then(setProducts)
      .finally(() => setLoading(false));
  }, [venueId]);

  useEffect(() => {
    if (selectedProduct === "all" || !selectedProduct) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    apiFetch<PriceChange[]>(`/api/retail/price-history/${selectedProduct}`)
      .then(setHistory)
      .catch(err => toast({ title: "Xato", description: err.message, variant: "destructive" }))
      .finally(() => setHistoryLoading(false));
  }, [selectedProduct, toast]);

  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.category.toLowerCase().includes(search.toLowerCase())
  );

  const prodPag = useTablePagination(filteredProducts);
  const histPag = useTablePagination(history);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="p-4 space-y-4">
      <div>
        <h1 className="text-xl font-bold">Narx Tarixi</h1>
        <p className="text-sm text-muted-foreground">Mahsulot narxlari o'zgarishlarini kuzatish</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Product list */}
        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Mahsulotlar</CardTitle>
            <div className="relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Qidirish..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
            </div>
          </CardHeader>
          <CardContent className="max-h-[60vh] overflow-y-auto space-y-1 p-3">
            {filteredProducts.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-4">Mahsulot topilmadi</div>
            ) : (
              prodPag.paginated.map(p => (
                <button
                  key={p.id}
                  onClick={() => setSelectedProduct(String(p.id))}
                  className={`w-full text-left p-2.5 rounded-lg transition-colors ${
                    selectedProduct === String(p.id) ? "bg-primary/10 border border-primary/30" : "hover:bg-muted/50"
                  }`}
                >
                  <div className="font-medium text-sm">{p.name}</div>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-xs text-muted-foreground">{p.category}</span>
                    <span className="text-sm font-bold">{fmt(p.price)}</span>
                  </div>
                </button>
              ))
            )}
            <TablePagination {...prodPag} />
          </CardContent>
        </Card>

        {/* Price history */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4" />
              {selectedProduct !== "all"
                ? `${products.find(p => p.id === Number(selectedProduct))?.name || ""} — narx tarixi`
                : "Mahsulot tanlang"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {selectedProduct === "all" ? (
              <div className="text-center text-muted-foreground py-12">
                <TrendingUp className="h-10 w-10 mx-auto mb-2 opacity-30" />
                Chap tomondagi ro'yxatdan mahsulotni tanlang
              </div>
            ) : historyLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin h-6 w-6 border-4 border-primary border-t-transparent rounded-full" />
              </div>
            ) : history.length === 0 ? (
              <div className="text-center text-muted-foreground py-12">
                Bu mahsulot uchun narx o'zgarishi topilmadi
              </div>
            ) : (
              <>
              <div className="space-y-2">
                {histPag.paginated.map(h => {
                  const increased = h.newPrice > h.oldPrice;
                  const diff = h.newPrice - h.oldPrice;
                  const pct = h.oldPrice > 0 ? Math.round(Math.abs(diff) / h.oldPrice * 100) : 0;
                  return (
                    <div key={h.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                      <div className="flex items-center gap-3">
                        <div className={`h-8 w-8 rounded-full flex items-center justify-center ${increased ? "bg-red-500/10" : "bg-emerald-500/10"}`}>
                          {increased ? <TrendingUp className="h-4 w-4 text-red-500" /> : <TrendingDown className="h-4 w-4 text-emerald-500" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 text-sm">
                            <span className="text-muted-foreground line-through">{fmt(h.oldPrice)}</span>
                            <ArrowRight className="h-3 w-3" />
                            <span className="font-bold">{fmt(h.newPrice)}</span>
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(h.changedAt).toLocaleString("uz-UZ")}
                            {h.changedBy && ` • ${h.changedBy}`}
                          </div>
                        </div>
                      </div>
                      <span className={`text-sm font-bold ${increased ? "text-red-500" : "text-emerald-500"}`}>
                        {increased ? "+" : ""}{pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
              <TablePagination {...histPag} />
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

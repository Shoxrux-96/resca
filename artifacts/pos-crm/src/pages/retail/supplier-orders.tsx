import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  ClipboardList, Plus, Package, Truck, X, Save,
  CheckCircle2, Clock, AlertTriangle, Search,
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

type Supplier = { id: number; name: string; phone: string; companyName: string | null };
type Product = { id: number; name: string; price: number; barcode: string | null };
type OrderItem = { productId: number; productName: string; quantity: number; unitPrice: number };
type SupplierOrder = {
  id: number;
  supplierId: number;
  supplierName: string;
  status: string;
  totalAmount: number;
  notes: string | null;
  createdAt: string;
  items: OrderItem[];
};

export default function SupplierOrders() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<{ productId: string; quantity: string; unitPrice: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!venueId) return;
    Promise.all([
      apiFetch<SupplierOrder[]>(`/api/retail/supplier-orders?venue_id=${venueId}`),
      apiFetch<Supplier[]>(`/api/venues/${venueId}/suppliers`),
      apiFetch<Product[]>(`/api/venues/${venueId}/products`),
    ]).then(([o, s, p]) => {
      setOrders(o);
      setSuppliers(s);
      setProducts(p);
    }).finally(() => setLoading(false));
  }, [venueId]);

  const addItem = () => setItems([...items, { productId: "", quantity: "1", unitPrice: "" }]);
  const removeItem = (i: number) => setItems(items.filter((_, idx) => idx !== i));
  const updateItem = (i: number, field: string, value: string) => {
    setItems(items.map((it, idx) => {
      if (idx !== i) return it;
      const updated = { ...it, [field]: value };
      if (field === "productId") {
        const prod = products.find(p => p.id === Number(value));
        if (prod) updated.unitPrice = String(prod.price);
      }
      return updated;
    }));
  };

  const handleSave = async () => {
    if (!selectedSupplier || items.length === 0 || !venueId) return;
    setSaving(true);
    try {
      const order = await apiFetch<SupplierOrder>("/api/retail/supplier-orders", {
        method: "POST",
        body: JSON.stringify({
          venueId,
          supplierId: Number(selectedSupplier),
          notes: notes || undefined,
          items: items.map(it => ({
            productId: Number(it.productId),
            quantity: Number(it.quantity),
            unitPrice: Number(it.unitPrice),
          })),
        }),
      });
      setOrders([order, ...orders]);
      toast({ title: "Buyurtma yaratildi" });
      setShowForm(false);
      setSelectedSupplier("");
      setNotes("");
      setItems([]);
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const statusIcon = (s: string) => {
    if (s === "delivered") return <CheckCircle2 className="h-4 w-4 text-emerald-500" />;
    if (s === "pending") return <Clock className="h-4 w-4 text-yellow-500" />;
    return <AlertTriangle className="h-4 w-4 text-orange-500" />;
  };
  const statusLabel = (s: string) => {
    const map: Record<string, string> = { pending: "Kutilmoqda", shipped: "Yo'lda", delivered: "Yetkazildi", cancelled: "Bekor" };
    return map[s] || s;
  };

  const filtered = orders.filter(o => {
    if (statusFilter !== "all" && o.status !== statusFilter) return false;
    if (search && !o.supplierName.toLowerCase().includes(search.toLowerCase()) && !String(o.id).includes(search)) return false;
    return true;
  });

  const pag = useTablePagination(filtered);

  const orderTotal = items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.unitPrice), 0);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Ta'minotchi Buyurtmalari</h1>
          <p className="text-sm text-muted-foreground">Ta'minotchilardan tovar buyurtma qilish</p>
        </div>
        <Button onClick={() => { setShowForm(true); addItem(); }}>
          <Plus className="h-4 w-4 mr-2" /> Yangi buyurtma
        </Button>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Qidirish..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Barchasi</SelectItem>
            <SelectItem value="pending">Kutilmoqda</SelectItem>
            <SelectItem value="shipped">Yo'lda</SelectItem>
            <SelectItem value="delivered">Yetkazildi</SelectItem>
            <SelectItem value="cancelled">Bekor</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* New order form */}
      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <ClipboardList className="h-4 w-4" /> Yangi buyurtma
              </CardTitle>
              <Button size="icon" variant="ghost" onClick={() => { setShowForm(false); setItems([]); }}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium">Ta'minotchi *</label>
                <Select value={selectedSupplier} onValueChange={setSelectedSupplier}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Tanlang" /></SelectTrigger>
                  <SelectContent>
                    {suppliers.map(s => (
                      <SelectItem key={s.id} value={String(s.id)}>{s.name} {s.companyName && `(${s.companyName})`}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium">Izoh</label>
                <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Qo'shimcha ma'lumot" className="mt-1" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">Buyurtma mahsulotlari</label>
                <Button size="sm" variant="outline" onClick={addItem}>
                  <Plus className="h-3 w-3 mr-1" /> Qo'shish
                </Button>
              </div>
              {items.map((it, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select value={it.productId} onValueChange={v => updateItem(i, "productId", v)}>
                    <SelectTrigger className="flex-1"><SelectValue placeholder="Mahsulot" /></SelectTrigger>
                    <SelectContent>
                      {products.map(p => (
                        <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input type="number" value={it.quantity} onChange={e => updateItem(i, "quantity", e.target.value)} placeholder="Soni" className="w-20" />
                  <Input type="number" value={it.unitPrice} onChange={e => updateItem(i, "unitPrice", e.target.value)} placeholder="Narxi" className="w-28" />
                  <span className="text-sm font-medium w-28 text-right">{fmt(Number(it.quantity) * Number(it.unitPrice))}</span>
                  <Button size="icon" variant="ghost" className="text-red-500 shrink-0" onClick={() => removeItem(i)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t">
              <span className="font-bold">Jami: {fmt(orderTotal)}</span>
              <Button onClick={handleSave} disabled={saving || !selectedSupplier || items.length === 0}>
                <Save className="h-4 w-4 mr-2" /> {saving ? "Saqlanmoqda..." : "Buyurtma berish"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Orders list */}
      {filtered.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground">
          <Truck className="h-10 w-10 mx-auto mb-2 opacity-30" />
          Buyurtmalar mavjud emas
        </CardContent></Card>
      ) : (
        <>
        <div className="space-y-3">
          {pag.paginated.map(o => (
            <Card key={o.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      {statusIcon(o.status)}
                      <span className="font-medium">#{o.id} — {o.supplierName}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted">{statusLabel(o.status)}</span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {new Date(o.createdAt).toLocaleString("uz-UZ")}
                      {o.notes && ` • ${o.notes}`}
                    </div>
                  </div>
                  <span className="font-bold">{fmt(o.totalAmount)}</span>
                </div>
                {o.items.length > 0 && (
                  <div className="mt-3 border-t pt-2 space-y-1">
                    {o.items.map((it, i) => (
                      <div key={i} className="flex justify-between text-sm">
                        <span>{it.productName} × {it.quantity}</span>
                        <span>{fmt(it.unitPrice * it.quantity)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
        <TablePagination {...pag} />
        </>
      )}
    </div>
  );
}

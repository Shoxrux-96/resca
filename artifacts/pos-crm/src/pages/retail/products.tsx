import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import {
  Package, Plus, Search, Edit2, Trash2, Barcode, X,
} from "lucide-react";

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ").format(n) + " so'm";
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

type Product = {
  id: number;
  name: string;
  price: number;
  category: string;
  barcode: string | null;
  description: string | null;
  imageUrl: string | null;
  stock: number | null;
  isAvailable: boolean;
};

export default function RetailProducts() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "", price: "", category: "", barcode: "", description: "", stock: "",
  });

  const loadProducts = () => {
    if (!venueId) return;
    apiFetch<Product[]>(`/api/venues/${venueId}/products`)
      .then(setProducts)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadProducts(); }, [venueId]);

  const resetForm = () => {
    setForm({ name: "", price: "", category: "", barcode: "", description: "", stock: "" });
    setEditingId(null);
    setShowForm(false);
  };

  const startEdit = (p: Product) => {
    setForm({
      name: p.name,
      price: String(p.price),
      category: p.category,
      barcode: p.barcode ?? "",
      description: p.description ?? "",
      stock: p.stock != null ? String(p.stock) : "",
    });
    setEditingId(p.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!venueId || !form.name || !form.price || !form.category) return;
    const body = {
      name: form.name,
      price: Number(form.price),
      category: form.category,
      barcode: form.barcode || null,
      description: form.description || null,
      stock: form.stock ? Number(form.stock) : null,
    };

    try {
      if (editingId) {
        await apiFetch(`/api/venues/${venueId}/products/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast({ title: "Mahsulot yangilandi" });
      } else {
        await apiFetch(`/api/venues/${venueId}/products`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast({ title: "Mahsulot qo'shildi" });
      }
      resetForm();
      loadProducts();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const handleDelete = async (id: number) => {
    if (!venueId) return;
    if (!confirm("Mahsulotni o'chirmoqchimisiz?")) return;
    try {
      await apiFetch(`/api/venues/${venueId}/products/${id}`, { method: "DELETE" });
      toast({ title: "Mahsulot o'chirildi" });
      loadProducts();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.barcode && p.barcode.includes(search)) ||
    p.category.toLowerCase().includes(search.toLowerCase())
  );

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);

  const categories = [...new Set(products.map(p => p.category))];

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Package className="h-6 w-6" /> Mahsulotlar
        </h1>
        <Button onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Qo'shish
        </Button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Nomi, barcode yoki kategoriya bo'yicha qidiring..."
          value={search}
          onChange={e => { setSearch(e.target.value); resetPage(); }}
          className="pl-10"
        />
      </div>

      {/* Add/Edit Form */}
      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center justify-between">
              <span>{editingId ? "Mahsulotni tahrirlash" : "Yangi mahsulot"}</span>
              <Button size="icon" variant="ghost" onClick={resetForm}><X className="h-4 w-4" /></Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input placeholder="Nomi *" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              <Input placeholder="Narxi *" type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} />
              <Input placeholder="Kategoriya *" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} list="categories" />
              <Input placeholder="Barcode" value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} />
              <Input placeholder="Miqdori" type="number" value={form.stock} onChange={e => setForm(f => ({ ...f, stock: e.target.value }))} />
              <Input placeholder="Tavsif" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <datalist id="categories">
              {categories.map(c => <option key={c} value={c} />)}
            </datalist>
            <Button onClick={handleSubmit}>
              {editingId ? "Saqlash" : "Qo'shish"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Products table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium">Nomi</th>
                  <th className="text-left p-3 font-medium">Kategoriya</th>
                  <th className="text-left p-3 font-medium">Barcode</th>
                  <th className="text-right p-3 font-medium">Narxi</th>
                  <th className="text-right p-3 font-medium">Miqdori</th>
                  <th className="text-right p-3 font-medium">Amallar</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(p => (
                  <tr key={p.id} className="border-b hover:bg-muted/30">
                    <td className="p-3">
                      <div className="font-medium">{p.name}</div>
                      {p.description && <div className="text-xs text-muted-foreground">{p.description}</div>}
                    </td>
                    <td className="p-3">{p.category}</td>
                    <td className="p-3">
                      {p.barcode ? (
                        <span className="flex items-center gap-1 text-xs">
                          <Barcode className="h-3 w-3" /> {p.barcode}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="p-3 text-right font-medium">{fmt(p.price)}</td>
                    <td className="p-3 text-right">{p.stock ?? "—"}</td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(p)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(p.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Mahsulot topilmadi</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination {...pag} />
        </CardContent>
      </Card>
    </div>
  );
}

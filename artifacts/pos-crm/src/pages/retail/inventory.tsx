import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import {
  Warehouse, Plus, Search, Edit2, Trash2, AlertTriangle, X,
} from "lucide-react";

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

export default function RetailInventory() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [items, setItems] = useState<InvItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "", unit: "dona", quantity: "", minQuantity: "", costPrice: "", barcode: "", expiryDate: "",
  });

  const loadItems = () => {
    if (!venueId) return;
    apiFetch<InvItem[]>(`/api/venues/${venueId}/inventory`)
      .then(setItems)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadItems(); }, [venueId]);

  const resetForm = () => {
    setForm({ name: "", unit: "dona", quantity: "", minQuantity: "", costPrice: "", barcode: "", expiryDate: "" });
    setEditingId(null);
    setShowForm(false);
  };

  const startEdit = (item: InvItem) => {
    setForm({
      name: item.name,
      unit: item.unit,
      quantity: String(item.quantity),
      minQuantity: String(item.minQuantity),
      costPrice: String(item.costPrice),
      barcode: item.barcode ?? "",
      expiryDate: item.expiryDate ?? "",
    });
    setEditingId(item.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!venueId || !form.name || !form.unit) return;
    const body: any = {
      name: form.name,
      unit: form.unit,
      quantity: Number(form.quantity) || 0,
      minQuantity: Number(form.minQuantity) || 0,
      costPrice: Number(form.costPrice) || 0,
      barcode: form.barcode || null,
      expiryDate: form.expiryDate || null,
    };

    try {
      if (editingId) {
        await apiFetch(`/api/venues/${venueId}/inventory/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast({ title: "Mahsulot yangilandi" });
      } else {
        await apiFetch(`/api/venues/${venueId}/inventory`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast({ title: "Mahsulot qo'shildi" });
      }
      resetForm();
      loadItems();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const handleDelete = async (id: number) => {
    if (!venueId) return;
    if (!confirm("O'chirmoqchimisiz?")) return;
    try {
      await apiFetch(`/api/venues/${venueId}/inventory/${id}`, { method: "DELETE" });
      toast({ title: "O'chirildi" });
      loadItems();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const filtered = items.filter(i =>
    i.name.toLowerCase().includes(search.toLowerCase()) ||
    (i.barcode && i.barcode.includes(search))
  );

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);

  const lowStock = items.filter(i => i.quantity <= i.minQuantity);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Warehouse className="h-6 w-6" /> Omborxona
        </h1>
        <Button onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Qo'shish
        </Button>
      </div>

      {lowStock.length > 0 && (
        <Card className="border-orange-500/50 bg-orange-500/5">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-orange-500 font-medium">
              <AlertTriangle className="h-4 w-4" />
              {lowStock.length} ta mahsulot kam qolgan!
            </div>
          </CardContent>
        </Card>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Nomi yoki barcode bo'yicha qidiring..."
          value={search}
          onChange={e => { setSearch(e.target.value); resetPage(); }}
          className="pl-10"
        />
      </div>

      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center justify-between">
              <span>{editingId ? "Tahrirlash" : "Yangi mahsulot"}</span>
              <Button size="icon" variant="ghost" onClick={resetForm}><X className="h-4 w-4" /></Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Input placeholder="Nomi *" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              <select
                value={form.unit}
                onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                <option value="dona">dona</option>
                <option value="kg">kg</option>
                <option value="litr">litr</option>
                <option value="paket">paket</option>
                <option value="quti">quti</option>
                <option value="metr">metr</option>
              </select>
              <Input placeholder="Miqdori" type="number" value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} />
              <Input placeholder="Min. miqdor" type="number" value={form.minQuantity} onChange={e => setForm(f => ({ ...f, minQuantity: e.target.value }))} />
              <Input placeholder="Tan narxi" type="number" value={form.costPrice} onChange={e => setForm(f => ({ ...f, costPrice: e.target.value }))} />
              <Input placeholder="Barcode" value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} />
              <Input placeholder="Yaroqlilik muddati" type="date" value={form.expiryDate} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))} />
            </div>
            <Button onClick={handleSubmit}>
              {editingId ? "Saqlash" : "Qo'shish"}
            </Button>
          </CardContent>
        </Card>
      )}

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
                  <th className="text-left p-3 font-medium">Barcode</th>
                  <th className="text-left p-3 font-medium">Muddat</th>
                  <th className="text-right p-3 font-medium">Amallar</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(item => (
                  <tr key={item.id} className={`border-b hover:bg-muted/30 ${item.quantity <= item.minQuantity ? "bg-red-500/5" : ""}`}>
                    <td className="p-3 font-medium">{item.name}</td>
                    <td className="p-3">{item.unit}</td>
                    <td className={`p-3 text-right font-bold ${item.quantity <= item.minQuantity ? "text-red-500" : ""}`}>
                      {item.quantity}
                    </td>
                    <td className="p-3 text-right text-muted-foreground">{item.minQuantity}</td>
                    <td className="p-3 text-right">{new Intl.NumberFormat("uz-UZ").format(item.costPrice)}</td>
                    <td className="p-3 text-xs">{item.barcode || "—"}</td>
                    <td className="p-3 text-xs">
                      {item.expiryDate ? (
                        <span className={new Date(item.expiryDate) < new Date() ? "text-red-500 font-bold" : ""}>
                          {item.expiryDate}
                        </span>
                      ) : "—"}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(item)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(item.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">Mahsulot topilmadi</td></tr>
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

import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Truck, Plus, Search, Edit2, Trash2, Phone, MapPin, X,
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

type Supplier = {
  id: number;
  venueId: number;
  name: string;
  companyName: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
};

export default function RetailSuppliers() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "", companyName: "", phone: "", address: "", notes: "",
  });

  const loadSuppliers = () => {
    apiFetch<Supplier[]>("/api/retail/suppliers")
      .then(setSuppliers)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadSuppliers(); }, []);

  const resetForm = () => {
    setForm({ name: "", companyName: "", phone: "", address: "", notes: "" });
    setEditingId(null);
    setShowForm(false);
  };

  const startEdit = (s: Supplier) => {
    setForm({
      name: s.name,
      companyName: s.companyName ?? "",
      phone: s.phone ?? "",
      address: s.address ?? "",
      notes: s.notes ?? "",
    });
    setEditingId(s.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!form.name) return;
    const body = {
      name: form.name,
      companyName: form.companyName || null,
      phone: form.phone || null,
      address: form.address || null,
      notes: form.notes || null,
    };
    try {
      if (editingId) {
        await apiFetch(`/api/retail/suppliers/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast({ title: "Ta'minotchi yangilandi" });
      } else {
        await apiFetch("/api/retail/suppliers", {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast({ title: "Ta'minotchi qo'shildi" });
      }
      resetForm();
      loadSuppliers();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Ta'minotchini o'chirmoqchimisiz?")) return;
    try {
      await apiFetch(`/api/retail/suppliers/${id}`, { method: "DELETE" });
      toast({ title: "Ta'minotchi o'chirildi" });
      loadSuppliers();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const filtered = suppliers.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    (s.companyName && s.companyName.toLowerCase().includes(search.toLowerCase())) ||
    (s.phone && s.phone.includes(search))
  );

  const pag = useTablePagination(filtered);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Truck className="h-6 w-6" /> Ta'minotchilar
        </h1>
        <Button onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Qo'shish
        </Button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Nomi, kompaniya yoki telefon bo'yicha qidiring..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-10"
        />
      </div>

      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center justify-between">
              <span>{editingId ? "Tahrirlash" : "Yangi ta'minotchi"}</span>
              <Button size="icon" variant="ghost" onClick={resetForm}><X className="h-4 w-4" /></Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input placeholder="Ismi *" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              <Input placeholder="Kompaniya nomi" value={form.companyName} onChange={e => setForm(f => ({ ...f, companyName: e.target.value }))} />
              <Input placeholder="Telefon" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              <Input placeholder="Manzil" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
              <Input placeholder="Izoh" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className="md:col-span-2" />
            </div>
            <Button onClick={handleSubmit}>
              {editingId ? "Saqlash" : "Qo'shish"}
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {pag.paginated.map(s => (
          <Card key={s.id}>
            <CardContent className="pt-4">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-bold text-lg">{s.name}</div>
                  {s.companyName && <div className="text-sm text-muted-foreground">{s.companyName}</div>}
                </div>
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(s)}>
                    <Edit2 className="h-3 w-3" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(s.id)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
              <div className="mt-3 space-y-1 text-sm">
                {s.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="h-3 w-3 text-muted-foreground" />
                    <a href={`tel:${s.phone}`} className="hover:underline">{s.phone}</a>
                  </div>
                )}
                {s.address && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3 w-3 text-muted-foreground" />
                    <span>{s.address}</span>
                  </div>
                )}
                {s.notes && <div className="text-xs text-muted-foreground mt-2">{s.notes}</div>}
              </div>
            </CardContent>
          </Card>
        ))}
        {pag.paginated.length === 0 && (
          <div className="col-span-full text-center text-muted-foreground py-8">
            Ta'minotchi topilmadi
          </div>
        )}
      </div>
      <TablePagination {...pag} />
    </div>
  );
}

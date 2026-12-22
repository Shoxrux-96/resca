import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Users, Plus, Search, Edit2, Trash2, Phone, X, Save, User,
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

type Customer = {
  id: number;
  name: string;
  phone: string;
  address: string | null;
  notes: string | null;
  totalDebt: number;
  createdAt: string;
};

export default function Customers() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", address: "", notes: "" });
  const [saving, setSaving] = useState(false);

  const load = () => {
    if (!venueId) return;
    apiFetch<Customer[]>(`/api/venues/${venueId}/customers`)
      .then(setCustomers)
      .finally(() => setLoading(false));
  };

  useEffect(load, [venueId]);

  const openEdit = (c: Customer) => {
    setForm({ name: c.name, phone: c.phone, address: c.address || "", notes: c.notes || "" });
    setEditId(c.id);
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.phone || !venueId) return;
    setSaving(true);
    try {
      if (editId) {
        await apiFetch(`/api/venues/${venueId}/customers/${editId}`, {
          method: "PUT",
          body: JSON.stringify(form),
        });
        toast({ title: "Mijoz yangilandi" });
      } else {
        await apiFetch(`/api/venues/${venueId}/customers`, {
          method: "POST",
          body: JSON.stringify(form),
        });
        toast({ title: "Mijoz qo'shildi" });
      }
      setShowForm(false);
      setEditId(null);
      setForm({ name: "", phone: "", address: "", notes: "" });
      load();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!venueId) return;
    try {
      await apiFetch(`/api/venues/${venueId}/customers/${id}`, { method: "DELETE" });
      toast({ title: "Mijoz o'chirildi" });
      load();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const filtered = customers.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.phone.includes(search)
  );

  const pag = useTablePagination(filtered);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Mijozlar</h1>
          <p className="text-sm text-muted-foreground">{customers.length} ta mijoz</p>
        </div>
        <Button onClick={() => { setShowForm(true); setEditId(null); setForm({ name: "", phone: "", address: "", notes: "" }); }}>
          <Plus className="h-4 w-4 mr-2" /> Yangi mijoz
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Nomi yoki telefon..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
      </div>

      {/* Form */}
      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{editId ? "Mijozni tahrirlash" : "Yangi mijoz"}</CardTitle>
              <Button size="icon" variant="ghost" onClick={() => setShowForm(false)}><X className="h-4 w-4" /></Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium">Ism *</label>
                <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-sm font-medium">Telefon *</label>
                <Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+998..." className="mt-1" />
              </div>
              <div>
                <label className="text-sm font-medium">Manzil</label>
                <Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-sm font-medium">Izoh</label>
                <Input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div className="flex justify-end mt-4">
              <Button onClick={handleSave} disabled={saving || !form.name || !form.phone}>
                <Save className="h-4 w-4 mr-2" /> {saving ? "Saqlanmoqda..." : "Saqlash"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Customer list */}
      {filtered.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground">
          <Users className="h-10 w-10 mx-auto mb-2 opacity-30" />
          Mijoz topilmadi
        </CardContent></Card>
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {pag.paginated.map(c => (
            <Card key={c.id} className="hover:shadow-md transition-shadow">
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                      <User className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-sm text-muted-foreground flex items-center gap-1">
                        <Phone className="h-3 w-3" /> {c.phone}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(c)}>
                      <Edit2 className="h-3 w-3" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(c.id)}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                {c.totalDebt > 0 && (
                  <div className="mt-2 text-sm text-red-500 font-medium">Qarz: {fmt(c.totalDebt)}</div>
                )}
                {c.address && <div className="text-xs text-muted-foreground mt-1">{c.address}</div>}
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

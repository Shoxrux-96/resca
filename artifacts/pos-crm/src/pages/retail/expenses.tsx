import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  TrendingDown, Plus, Search, Edit2, Trash2, X, Save, Calendar,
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

type Expense = {
  id: number;
  amount: number;
  category: string;
  description: string | null;
  date: string;
  createdBy: string | null;
  itemName: string | null;
};

const CATEGORIES = [
  "Tovar xaridi",
  "Kommunal xizmatlar",
  "Ijara",
  "Maosh",
  "Transport",
  "Reklama",
  "Ta'mir",
  "Jihozlar",
  "Boshqa",
];

export default function Expenses() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({ amount: "", category: "", description: "", date: new Date().toISOString().slice(0, 10) });
  const [saving, setSaving] = useState(false);

  const load = () => {
    if (!venueId) return;
    apiFetch<Expense[]>(`/api/venues/${venueId}/expenses`)
      .then(setExpenses)
      .finally(() => setLoading(false));
  };

  useEffect(load, [venueId]);

  const handleSave = async () => {
    if (!form.amount || !form.category || !venueId) return;
    setSaving(true);
    try {
      if (editId) {
        await apiFetch(`/api/venues/${venueId}/expenses/${editId}`, {
          method: "PUT",
          body: JSON.stringify({ ...form, amount: Number(form.amount) }),
        });
        toast({ title: "Xarajat yangilandi" });
      } else {
        await apiFetch(`/api/venues/${venueId}/expenses`, {
          method: "POST",
          body: JSON.stringify({ ...form, amount: Number(form.amount) }),
        });
        toast({ title: "Xarajat qo'shildi" });
      }
      setShowForm(false);
      setEditId(null);
      setForm({ amount: "", category: "", description: "", date: new Date().toISOString().slice(0, 10) });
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
      await apiFetch(`/api/venues/${venueId}/expenses/${id}`, { method: "DELETE" });
      toast({ title: "Xarajat o'chirildi" });
      load();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const openEdit = (e: Expense) => {
    setForm({
      amount: String(e.amount),
      category: e.category,
      description: e.description || "",
      date: e.date ? e.date.slice(0, 10) : new Date().toISOString().slice(0, 10),
    });
    setEditId(e.id);
    setShowForm(true);
  };

  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const todayExpenses = expenses
    .filter(e => e.date?.startsWith(new Date().toISOString().slice(0, 10)))
    .reduce((sum, e) => sum + e.amount, 0);

  const filtered = expenses.filter(e => {
    if (catFilter !== "all" && e.category !== catFilter) return false;
    if (search && !(e.description || "").toLowerCase().includes(search.toLowerCase()) && !e.category.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const pag = useTablePagination(filtered);

  // Group by category
  const byCategory = expenses.reduce<Record<string, number>>((acc, e) => {
    acc[e.category] = (acc[e.category] || 0) + e.amount;
    return acc;
  }, {});

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Xarajatlar</h1>
          <p className="text-sm text-muted-foreground">Do'kon xarajatlarini boshqarish</p>
        </div>
        <Button onClick={() => { setShowForm(true); setEditId(null); setForm({ amount: "", category: "", description: "", date: new Date().toISOString().slice(0, 10) }); }}>
          <Plus className="h-4 w-4 mr-2" /> Yangi xarajat
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">Jami xarajat</div>
            <div className="text-xl font-bold text-red-500">{fmt(totalExpenses)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">Bugungi</div>
            <div className="text-xl font-bold">{fmt(todayExpenses)}</div>
          </CardContent>
        </Card>
        {Object.entries(byCategory).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([cat, total]) => (
          <Card key={cat}>
            <CardContent className="p-4">
              <div className="text-sm text-muted-foreground truncate">{cat}</div>
              <div className="text-xl font-bold">{fmt(total)}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Qidirish..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Barcha kategoriya</SelectItem>
            {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Form */}
      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{editId ? "Tahrirlash" : "Yangi xarajat"}</CardTitle>
              <Button size="icon" variant="ghost" onClick={() => setShowForm(false)}><X className="h-4 w-4" /></Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium">Summa *</label>
                <Input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-sm font-medium">Kategoriya *</label>
                <Select value={form.category} onValueChange={v => setForm({ ...form, category: v })}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Tanlang" /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium">Sana</label>
                <Input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-sm font-medium">Izoh</label>
                <Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div className="flex justify-end mt-4">
              <Button onClick={handleSave} disabled={saving || !form.amount || !form.category}>
                <Save className="h-4 w-4 mr-2" /> {saving ? "Saqlanmoqda..." : "Saqlash"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Expenses list */}
      {filtered.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground">
          <TrendingDown className="h-10 w-10 mx-auto mb-2 opacity-30" />
          Xarajat topilmadi
        </CardContent></Card>
      ) : (
        <>
        <div className="space-y-2">
          {pag.paginated.map(e => (
            <Card key={e.id}>
              <CardContent className="p-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-red-500/10 flex items-center justify-center">
                    <TrendingDown className="h-4 w-4 text-red-500" />
                  </div>
                  <div>
                    <div className="font-medium text-sm">{e.category}</div>
                    <div className="text-xs text-muted-foreground">
                      {e.description && `${e.description} • `}
                      <Calendar className="h-3 w-3 inline" /> {e.date ? new Date(e.date).toLocaleDateString("uz-UZ") : "—"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-red-500">{fmt(e.amount)}</span>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(e)}>
                    <Edit2 className="h-3 w-3" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(e.id)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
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

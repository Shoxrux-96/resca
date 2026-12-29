import { Money } from "@/components/money";
import { exactSum, formatMoney } from "@/lib/money";
import { useLive } from "@/lib/live";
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
import { apiFetch } from "@/lib/api";
import { tr, trv } from "@/lib/i18n";

const fmt = formatMoney;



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

  const live = useLive();
  useEffect(load, [venueId, live]);

  const handleSave = async () => {
    if (!form.amount || !form.category || !venueId) return;
    setSaving(true);
    try {
      if (editId) {
        await apiFetch(`/api/venues/${venueId}/expenses/${editId}`, {
          method: "PUT",
          body: JSON.stringify({ ...form, amount: Number(form.amount) }),
        });
        toast({ title: tr("Xarajat yangilandi") });
      } else {
        await apiFetch(`/api/venues/${venueId}/expenses`, {
          method: "POST",
          body: JSON.stringify({ ...form, amount: Number(form.amount) }),
        });
        toast({ title: tr("Xarajat qo'shildi") });
      }
      setShowForm(false);
      setEditId(null);
      setForm({ amount: "", category: "", description: "", date: new Date().toISOString().slice(0, 10) });
      load();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!venueId) return;
    try {
      await apiFetch(`/api/venues/${venueId}/expenses/${id}`, { method: "DELETE" });
      toast({ title: tr("Xarajat o'chirildi") });
      load();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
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

  const now = new Date();
  const thisMonth = now.toISOString().slice(0, 7);
  const thisYear = String(now.getFullYear());

  const totalExpenses = exactSum(expenses.map(e => e.amount));
  const todayExpenses = exactSum(expenses
    .filter(e => e.date?.startsWith(now.toISOString().slice(0, 10)))
    .map(e => e.amount));
  const monthlyExpenses = exactSum(expenses
    .filter(e => e.date?.startsWith(thisMonth))
    .map(e => e.amount));
  const yearlyExpenses = exactSum(expenses
    .filter(e => e.date?.startsWith(thisYear))
    .map(e => e.amount));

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
          <h1 className="text-xl font-bold">{tr("Xarajatlar")}</h1>
          <p className="text-sm text-muted-foreground">{tr("Do'kon xarajatlarini boshqarish")}</p>
        </div>
        <Button onClick={() => { setShowForm(true); setEditId(null); setForm({ amount: "", category: "", description: "", date: new Date().toISOString().slice(0, 10) }); }}>
          <Plus className="h-4 w-4 mr-2" />{" "}{tr("Yangi xarajat")}
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">{tr("Bugungi")}</div>
            <Money value={todayExpenses} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">{tr("Oylik")}</div>
            <Money value={monthlyExpenses} className="text-amber-500" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">{tr("Yillik")}</div>
            <Money value={yearlyExpenses} className="text-red-500" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">{tr("Jami")}</div>
            <Money value={totalExpenses} />
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder={tr("Qidirish...")} value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Barcha kategoriya")}</SelectItem>
            {CATEGORIES.map(c => <SelectItem key={c} value={c}>{trv(c)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowForm(false)} />
          <div className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md mx-4">
            <div className="flex items-center justify-between p-4 border-b">
              <h3 className="font-bold text-lg">{editId ? tr("Xarajatni tahrirlash") : tr("Yangi xarajat")}</h3>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setShowForm(false)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-sm font-medium mb-1 block">{tr("Summa *")}</label>
                <Input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="0" className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{tr("Kategoriya *")}</label>
                <Select value={form.category} onValueChange={v => setForm({ ...form, category: v })}>
                  <SelectTrigger className="bg-input border-input"><SelectValue placeholder={tr("Tanlang")} /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(c => <SelectItem key={c} value={c}>{trv(c)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{tr("Sana")}</label>
                <Input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{tr("Izoh")}</label>
                <Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder={tr("Izoh...")} className="bg-input border-input" />
              </div>
              <Button onClick={handleSave} className="w-full bg-primary hover:bg-primary/90" disabled={saving || !form.amount || !form.category}>
                {saving ? tr("Saqlanmoqda...") : editId ? tr("Saqlash") : tr("Qo'shish")}
              </Button>
            </div>
          </div>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium">#</th>
                  <th className="text-left p-3 font-medium">{tr("Kategoriya")}</th>
                  <th className="text-left p-3 font-medium">{tr("Izoh")}</th>
                  <th className="text-left p-3 font-medium">{tr("Sana")}</th>
                  <th className="text-right p-3 font-medium">{tr("Summa")}</th>
                  <th className="text-right p-3 font-medium">{tr("Amallar")}</th>
                </tr>
              </thead>
              <tbody>
                {pag.paginated.map((e, i) => (
                  <tr key={e.id} className="border-b hover:bg-muted/30">
                    <td className="p-3 text-muted-foreground">{(pag.page - 1) * pag.pageSize + i + 1}</td>
                    <td className="p-3">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-medium">{trv(e.category)}</span>
                    </td>
                    <td className="p-3 max-w-[200px] truncate">{e.description || "—"}</td>
                    <td className="p-3 text-muted-foreground">{e.date ? new Date(e.date).toLocaleDateString("uz-UZ") : "—"}</td>
                    <td className="p-3 text-right font-bold text-red-500">{fmt(e.amount)}</td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(e)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(e.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {pag.paginated.length === 0 && (
                  <tr><td colSpan={6} className="text-center text-muted-foreground py-8">{tr("Xarajat topilmadi")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      <TablePagination {...pag} />
    </div>
  );
}

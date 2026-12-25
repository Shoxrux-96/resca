import { useLive } from "@/lib/live";
import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput, phoneReady, phoneValid, PHONE_ERROR } from "@/components/phone-input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Users, Plus, Trash2, X, Edit2, Search, Eye, EyeOff } from "lucide-react";
import { apiFetch, formatId } from "@/lib/api";

type StaffMember = {
  id: number;
  username: string;
  name: string | null;
  role: string;
  phone: string | null;
  salary: number | null;
  venueId: number | null;
  createdAt: string;
};

const RETAIL_ROLES: { value: string; label: string }[] = [
  { value: "shop_admin", label: "Do'kon Admin" },
  { value: "shop_kassir", label: "Kassir" },
  { value: "warehouse_manager", label: "Ombor mudiri" },
  { value: "warehouse_delivery", label: "Do'kon dastavkachisi" },
  { value: "shop_worker", label: "Ishchi" },
];

export default function RetailStaff() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    password: "", fullName: "", role: "shop_kassir", phone: "", salary: "",
  });
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const loadStaff = () => {
    if (!venueId) return;
    apiFetch<StaffMember[]>(`/api/venues/${venueId}/users`)
      .then(setStaff)
      .finally(() => setLoading(false));
  };

  const live = useLive();
  useEffect(() => { loadStaff(); }, [venueId, live]);

  const resetForm = () => {
    setForm({ password: "", fullName: "", role: "shop_kassir", phone: "", salary: "" });
    setEditId(null);
    setShowForm(false);
    setShowPassword(false);
  };

  const startEdit = (s: StaffMember) => {
    setForm({
      fullName: s.name || "",
      phone: s.phone || "",
      role: s.role,
      password: "",
      salary: s.salary ? String(s.salary) : "",
    });
    setEditId(s.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!venueId) return;
    setSaving(true);
    try {
      if (editId) {
        if (!phoneValid(form.phone)) throw new Error(PHONE_ERROR);
        const body: Record<string, any> = {};
        if (form.fullName) body.name = form.fullName;
        if (form.phone) body.phone = form.phone;
        if (form.role) body.role = form.role;
        if (form.password) body.password = form.password;
        if (form.salary) body.salary = parseFloat(form.salary);
        await apiFetch(`/api/venues/${venueId}/users/${editId}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        toast({ title: "Hodim yangilandi" });
      } else {
        if (!phoneReady(form.phone) || !form.password || !form.fullName) {
          toast({ title: "Xato", description: "Telefon (9 raqam), ism va parol majburiy", variant: "destructive" });
          setSaving(false);
          return;
        }
        await apiFetch(`/api/venues/${venueId}/users`, {
          method: "POST",
          body: JSON.stringify({
            username: form.phone,
            password: form.password,
            name: form.fullName,
            role: form.role,
            phone: form.phone,
            salary: form.salary ? parseFloat(form.salary) : null,
          }),
        });
        toast({ title: "Hodim qo'shildi" });
      }
      resetForm();
      loadStaff();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!venueId) return;
    if (!confirm("Hodimni o'chirmoqchimisiz?")) return;
    try {
      await apiFetch(`/api/venues/${venueId}/users/${id}`, { method: "DELETE" });
      toast({ title: "Hodim o'chirildi" });
      loadStaff();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const roleLabel = (role: string) => RETAIL_ROLES.find(r => r.value === role)?.label ?? role;

  const filtered = staff.filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (s.name || "").toLowerCase().includes(q) || (s.phone || "").includes(q) || roleLabel(s.role).toLowerCase().includes(q);
  });

  const pag = useTablePagination(filtered);

  const fmt = (n: number | null) => n != null ? n.toLocaleString("uz-UZ") : "—";

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Users className="h-6 w-6" /> Hodimlar
        </h1>
        <Button onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Qo'shish
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Qidirish..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
        <span className="text-sm text-muted-foreground">{filtered.length} hodim</span>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={resetForm} />
          <div className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md mx-4">
            <div className="flex items-center justify-between p-4 border-b">
              <h3 className="font-bold text-lg">{editId ? "Hodimni tahrirlash" : "Yangi hodim"}</h3>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={resetForm}><X className="h-4 w-4" /></Button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-sm font-medium mb-1 block">To'liq ismi *</label>
                <Input value={form.fullName} onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))} placeholder="Hodim ismi" className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Telefon *</label>
                <PhoneInput value={form.phone} onChange={phone => setForm(f => ({ ...f, phone }))} />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{editId ? "Yangi parol (bo'sh = o'zgarmaydi)" : "Parol *"}</label>
                <div className="relative">
                  <Input type={showPassword ? "text" : "password"} value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="********" className="bg-input border-input pr-10" />
                  <button type="button" onClick={() => setShowPassword(p => !p)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">Lavozim *</label>
                  <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))} className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1 text-sm">
                    {RETAIL_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">Oylik maosh</label>
                  <Input type="number" value={form.salary} onChange={e => setForm(f => ({ ...f, salary: e.target.value }))} placeholder="0" className="bg-input border-input" />
                </div>
              </div>
              <Button onClick={handleSubmit} className="w-full bg-primary hover:bg-primary/90" disabled={saving}>
                {saving ? "Saqlanmoqda..." : editId ? "Saqlash" : "Qo'shish"}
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
                  <th className="text-left p-3 font-medium">ID</th>
                  <th className="text-left p-3 font-medium">Ism</th>
                  <th className="text-left p-3 font-medium">Telefon</th>
                  <th className="text-left p-3 font-medium">Lavozim</th>
                  <th className="text-right p-3 font-medium">Oylik maosh</th>
                  <th className="text-left p-3 font-medium">Qo'shilgan</th>
                  <th className="text-right p-3 font-medium">Amallar</th>
                </tr>
              </thead>
              <tbody>
                {pag.paginated.map(s => (
                  <tr key={s.id} className="border-b hover:bg-muted/30">
                    <td className="p-3 font-mono text-muted-foreground">{formatId(s.id)}</td>
                    <td className="p-3 font-medium">{s.name || s.username}</td>
                    <td className="p-3">{s.phone ? <a href={`tel:${s.phone}`} className="text-primary hover:underline">{s.phone}</a> : "—"}</td>
                    <td className="p-3">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted font-medium">{roleLabel(s.role)}</span>
                    </td>
                    <td className="p-3 text-right font-medium">{fmt(s.salary)}</td>
                    <td className="p-3 text-muted-foreground">{new Date(s.createdAt).toLocaleDateString("uz-UZ")}</td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(s)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(s.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {pag.paginated.length === 0 && (
                  <tr><td colSpan={7} className="text-center text-muted-foreground py-8">Hodim topilmadi</td></tr>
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

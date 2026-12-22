import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Users, Plus, Trash2, X, Shield, Edit2, Save } from "lucide-react";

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

type StaffMember = {
  id: number;
  username: string;
  name: string | null;
  role: string;
  phone: string | null;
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
  const [form, setForm] = useState({
    password: "", fullName: "", role: "shop_kassir", phone: "",
  });
  const [saving, setSaving] = useState(false);

  const loadStaff = () => {
    if (!venueId) return;
    apiFetch<StaffMember[]>(`/api/venues/${venueId}/users`)
      .then(setStaff)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadStaff(); }, [venueId]);

  const handlePhoneInput = (val: string) => {
    setForm(f => ({ ...f, phone: val.replace(/\D/g, "").slice(0, 9) }));
  };

  const resetForm = () => {
    setForm({ password: "", fullName: "", role: "shop_kassir", phone: "" });
    setEditId(null);
    setShowForm(false);
  };

  const startEdit = (s: StaffMember) => {
    setForm({
      fullName: s.name || "",
      phone: s.phone?.replace(/^\+998/, "") || "",
      role: s.role,
      password: "",
    });
    setEditId(s.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!venueId) return;
    setSaving(true);
    try {
      if (editId) {
        const body: Record<string, string> = {};
        if (form.fullName) body.name = form.fullName;
        if (form.phone && form.phone.length === 9) body.phone = form.phone;
        if (form.role) body.role = form.role;
        if (form.password) body.password = form.password;
        await apiFetch(`/api/venues/${venueId}/users/${editId}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        toast({ title: "Hodim yangilandi" });
      } else {
        if (!form.phone || form.phone.length !== 9 || !form.password || !form.fullName) {
          toast({ title: "Xato", description: "Telefon (9 raqam), ism va parol majburiy", variant: "destructive" });
          setSaving(false);
          return;
        }
        await apiFetch(`/api/venues/${venueId}/users`, {
          method: "POST",
          body: JSON.stringify({
            username: `+998${form.phone}`,
            password: form.password,
            name: form.fullName,
            role: form.role,
            phone: form.phone,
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

  const pag = useTablePagination(staff);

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

      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center justify-between">
              <span>{editId ? "Hodimni tahrirlash" : "Yangi hodim"}</span>
              <Button size="icon" variant="ghost" onClick={resetForm}><X className="h-4 w-4" /></Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input placeholder="To'liq ismi *" value={form.fullName} onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))} />
              <div className="flex">
                <span className="inline-flex items-center px-2.5 rounded-l-md border border-r-0 border-input bg-muted text-muted-foreground text-sm">+998</span>
                <Input
                  placeholder="901234567"
                  inputMode="numeric"
                  value={form.phone}
                  onChange={e => handlePhoneInput(e.target.value)}
                  maxLength={9}
                  className="rounded-l-none"
                />
              </div>
              <Input placeholder={editId ? "Yangi parol (bo'sh = o'zgarmaydi)" : "Parol *"} type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
              <select
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                {RETAIL_ROLES.map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <Button onClick={handleSubmit} disabled={saving}>
              <Save className="h-4 w-4 mr-1" /> {saving ? "Saqlanmoqda..." : editId ? "Saqlash" : "Qo'shish"}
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
                  <div className="font-bold text-lg">{s.name || s.username}</div>
                  {s.phone && <div className="text-sm text-muted-foreground">{s.phone}</div>}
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
              <div className="mt-2 flex items-center gap-2">
                <Shield className="h-3 w-3 text-muted-foreground" />
                <span className="text-sm font-medium">{roleLabel(s.role)}</span>
              </div>
            </CardContent>
          </Card>
        ))}
        {pag.paginated.length === 0 && (
          <div className="col-span-full text-center text-muted-foreground py-8">
            Hodim topilmadi
          </div>
        )}
      </div>
      <TablePagination {...pag} />
    </div>
  );
}

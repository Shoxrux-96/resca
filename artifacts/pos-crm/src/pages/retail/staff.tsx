import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Users, Plus, Trash2, X, Shield } from "lucide-react";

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
  fullName: string;
  role: string;
  phone: string | null;
  venueId: number | null;
  createdAt: string;
};

const RETAIL_ROLES: { value: string; label: string }[] = [
  { value: "shop_admin", label: "Do'kon Admin" },
  { value: "shop_kassir", label: "Kassir" },
  { value: "warehouse_manager", label: "Ombor mudiri" },
  { value: "shop_worker", label: "Ishchi" },
];

export default function RetailStaff() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    username: "", password: "", fullName: "", role: "shop_kassir", phone: "",
  });

  const loadStaff = () => {
    if (!venueId) return;
    apiFetch<StaffMember[]>(`/api/venues/${venueId}/users`)
      .then(setStaff)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadStaff(); }, [venueId]);

  const handleSubmit = async () => {
    if (!venueId || !form.username || !form.password || !form.fullName) return;
    try {
      await apiFetch(`/api/venues/${venueId}/users`, {
        method: "POST",
        body: JSON.stringify({
          username: form.username,
          password: form.password,
          fullName: form.fullName,
          role: form.role,
          phone: form.phone || null,
        }),
      });
      toast({ title: "Hodim qo'shildi" });
      setShowForm(false);
      setForm({ username: "", password: "", fullName: "", role: "shop_kassir", phone: "" });
      loadStaff();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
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

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Users className="h-6 w-6" /> Hodimlar
        </h1>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4 mr-1" /> Qo'shish
        </Button>
      </div>

      {showForm && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center justify-between">
              <span>Yangi hodim</span>
              <Button size="icon" variant="ghost" onClick={() => setShowForm(false)}><X className="h-4 w-4" /></Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input placeholder="To'liq ismi *" value={form.fullName} onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))} />
              <Input placeholder="Login *" value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} />
              <Input placeholder="Parol *" type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
              <select
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                {RETAIL_ROLES.map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
              <Input placeholder="Telefon" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
            </div>
            <Button onClick={handleSubmit}>Qo'shish</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {staff.map(s => (
          <Card key={s.id}>
            <CardContent className="pt-4">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-bold text-lg">{s.fullName}</div>
                  <div className="text-sm text-muted-foreground">@{s.username}</div>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(s.id)}>
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Shield className="h-3 w-3 text-muted-foreground" />
                <span className="text-sm font-medium">{roleLabel(s.role)}</span>
              </div>
              {s.phone && <div className="text-sm text-muted-foreground mt-1">{s.phone}</div>}
            </CardContent>
          </Card>
        ))}
        {staff.length === 0 && (
          <div className="col-span-full text-center text-muted-foreground py-8">
            Hodim topilmadi
          </div>
        )}
      </div>
    </div>
  );
}

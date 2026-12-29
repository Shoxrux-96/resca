import { useLive } from "@/lib/live";
import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput, phoneReady, phoneValid, PHONE_ERROR } from "@/components/phone-input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Truck, Plus, Search, Edit2, Trash2, Phone, MapPin, X, KeyRound, Lock, LockOpen,
} from "lucide-react";
import { apiFetch, formatId } from "@/lib/api";
import { tr } from "@/lib/i18n";



type Supplier = {
  id: number;
  venueId: number;
  name: string;
  companyName: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  hasLogin: boolean;
  sharedLogin: boolean;
  createdAt: string;
};

/** Tushunarsiz belgilarsiz (0/o, 1/l) 8 xonali tasodifiy parol. */
function randomPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), n => chars[n % chars.length]).join("");
}

export default function RetailSuppliers() {
  const { user } = useAuth();
  const { toast } = useToast();
  const canEdit = (user?.role as string) === "shop_admin"; // omborchi faqat ko'radi

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "", companyName: "", phone: "", address: "", notes: "", password: "",
  });

  const loadSuppliers = () => {
    apiFetch<Supplier[]>("/api/retail/suppliers")
      .then(setSuppliers)
      .finally(() => setLoading(false));
  };

  const live = useLive();
  useEffect(() => { loadSuppliers(); }, [live]);

  const resetForm = () => {
    setForm({ name: "", companyName: "", phone: "", address: "", notes: "", password: "" });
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
      password: "",
    });
    setEditingId(s.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    const problem = !form.name.trim() ? tr("Ta'minotchi nomini yozing")
      : !(editingId ? phoneValid(form.phone) : phoneReady(form.phone)) ? PHONE_ERROR
      : (form.password || !editingId) && !/^\S{8}$/.test(form.password) ? tr("Parol 8 ta belgidan iborat bo'lsin, bo'sh joysiz")
      : null;
    if (problem) { toast({ title: problem, variant: "destructive" }); return; }
    const body = {
      name: form.name,
      companyName: form.companyName || null,
      phone: form.phone || null,
      address: form.address || null,
      notes: form.notes || null,
      ...(form.password ? { password: form.password } : {}),
    };
    try {
      if (editingId) {
        await apiFetch(`/api/retail/suppliers/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast({ title: tr("Ta'minotchi yangilandi") });
      } else {
        const created = await apiFetch<Supplier>("/api/retail/suppliers", {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast(created.sharedLogin
          ? { title: tr("Ta'minotchi qo'shildi"), description: tr("Bu raqam tizimda bor ekan: u o'zining avvalgi paroli bilan kiradi.") }
          : { title: tr("Ta'minotchi qo'shildi"), description: tr("Login: {0}. Parolni unga yetkazing.", created.phone) });
      }
      resetForm();
      loadSuppliers();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    }
  };

  const toggleActive = async (s: Supplier) => {
    if (s.isActive && !confirm(tr("{0} endi do'koningizga yuk xati yubora olmaydi. Kirishi to'xtatilsinmi?", s.name))) return;
    try {
      await apiFetch(`/api/retail/suppliers/${s.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !s.isActive }) });
      loadSuppliers();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    }
  };

  const editing = suppliers.find(s => s.id === editingId);

  const handleDelete = async (id: number) => {
    if (!confirm(tr("Ta'minotchini o'chirmoqchimisiz?"))) return;
    try {
      await apiFetch(`/api/retail/suppliers/${id}`, { method: "DELETE" });
      toast({ title: tr("Ta'minotchi o'chirildi") });
      loadSuppliers();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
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
          <Truck className="h-6 w-6" />{" "}{tr("Ta'minotchilar")}
        </h1>
        {canEdit && <Button onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" />{" "}{tr("Qo'shish")}
        </Button>}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={tr("Nomi, kompaniya yoki telefon bo'yicha qidiring...")}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-10"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">{tr("Ta'minotchi topilmadi")}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-3 font-medium">{tr("ID")}</th>
                    <th className="text-left p-3 font-medium">{tr("Nomi")}</th>
                    <th className="text-left p-3 font-medium">{tr("Kompaniya")}</th>
                    <th className="text-left p-3 font-medium">{tr("Telefon")}</th>
                    <th className="text-left p-3 font-medium">{tr("Manzil")}</th>
                    <th className="text-left p-3 font-medium">{tr("Izoh")}</th>
                    <th className="text-left p-3 font-medium">{tr("Kabineti")}</th>
                    <th className="text-left p-3 font-medium">{tr("Holati")}</th>
                    <th className="text-left p-3 font-medium">{tr("Qo'shilgan")}</th>
                    <th className="text-right p-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {pag.paginated.map((s, i) => (
                    <tr key={s.id} className="border-b hover:bg-muted/30">
                      <td className="p-3 font-mono text-muted-foreground">{formatId(s.id)}</td>
                      <td className="p-3 font-medium">{s.name}</td>
                      <td className="p-3">{s.companyName || "—"}</td>
                      <td className="p-3">{s.phone ? <a href={`tel:${s.phone}`} className="text-primary hover:underline">{s.phone}</a> : "—"}</td>
                      <td className="p-3 max-w-[200px] truncate">{s.address || "—"}</td>
                      <td className="p-3 max-w-[200px] truncate">{s.notes || "—"}</td>
                      <td className="p-3 whitespace-nowrap">{s.hasLogin ? tr("Ochilgan") : !canEdit ? "—" : <button className="text-primary hover:underline" onClick={() => startEdit(s)}>{tr("Parol berish")}</button>}</td>
                      <td className="p-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${s.isActive ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>
                          {s.isActive ? tr("Faol") : tr("Nofaol")}
                        </span>
                      </td>
                      <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">{new Date(s.createdAt).toLocaleDateString("uz-UZ")}</td>
                      <td className="p-3 text-right">
                        {canEdit && <div className="flex items-center justify-end gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7" title={s.isActive ? tr("Kirishini to'xtatish") : tr("Kirishini ochish")} onClick={() => toggleActive(s)}>
                            {s.isActive ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5 text-amber-600" />}
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" title={tr("Tahrirlash")} onClick={() => startEdit(s)}>
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(s.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <TablePagination {...pag} />

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={resetForm} />
          <div className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md mx-4">
            <div className="flex items-center justify-between p-4 border-b">
              <h3 className="font-bold text-lg">{editingId ? tr("Ta'minotchini tahrirlash") : tr("Yangi ta'minotchi")}</h3>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={resetForm}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-sm font-medium flex items-center gap-1 mb-1"><Truck className="h-3.5 w-3.5" />{" "}{tr("Nomi *")}</label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={tr("Ta'minotchi nomi")} className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{tr("Kompaniya nomi")}</label>
                <Input value={form.companyName} onChange={e => setForm(f => ({ ...f, companyName: e.target.value }))} placeholder={tr("Kompaniya nomi")} className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium flex items-center gap-1 mb-1"><Phone className="h-3.5 w-3.5" />{" "}{tr("Telefon (login) *")}</label>
                <PhoneInput value={form.phone} onChange={phone => setForm(f => ({ ...f, phone }))} disabled={editing?.sharedLogin} />
              </div>
              {editing?.sharedLogin ? (
                <p className="text-xs text-muted-foreground">{tr("Bu ta'minotchi boshqa do'kon bilan ham ishlaydi: login va parolini faqat o'zi almashtira oladi.")}</p>
              ) : (
                <div>
                  <label className="text-sm font-medium flex items-center gap-1 mb-1"><KeyRound className="h-3.5 w-3.5" /> {editing?.hasLogin ? tr("Yangi parol (bo'sh = o'zgarmaydi)") : tr("Parol, 8 ta belgi *")}</label>
                  <div className="flex gap-2">
                    <Input value={form.password} maxLength={8} autoComplete="off" onChange={e => setForm(f => ({ ...f, password: e.target.value.replace(/\s/g, "") }))} placeholder={tr("8 ta belgi")} className="bg-input border-input font-mono" />
                    <Button type="button" variant="outline" onClick={() => setForm(f => ({ ...f, password: randomPassword() }))}>{tr("Yaratish")}</Button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{tr("Ta'minotchi shu raqam va parol bilan kirib, do'koningizga yuk xati yuboradi.")}</p>
                </div>
              )}
              <div>
                <label className="text-sm font-medium flex items-center gap-1 mb-1"><MapPin className="h-3.5 w-3.5" />{" "}{tr("Manzil")}</label>
                <Input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} placeholder={tr("Manzil")} className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{tr("Izoh")}</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder={tr("Izoh...")} className="w-full rounded-md border border-input bg-input px-3 py-2 text-sm resize-none h-16" />
              </div>
              <Button onClick={handleSubmit} className="w-full bg-primary hover:bg-primary/90">
                {editingId ? tr("Saqlash") : tr("Qo'shish")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

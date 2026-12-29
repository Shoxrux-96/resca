import { Money } from "@/components/money";
import { exactSum, formatMoney } from "@/lib/money";
import { useLive } from "@/lib/live";
import { Fragment, useState, useEffect, useMemo } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput, localPhone, phoneReady, phoneValid } from "@/components/phone-input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Users, Search, Plus, X, Phone, MapPin, Edit2, Trash2, Banknote, ChevronDown, ChevronUp,
} from "lucide-react";
import { apiFetch, formatId } from "@/lib/api";
import { tr } from "@/lib/i18n";

const fmt = formatMoney;




type Customer = {
  id: number; name: string; phone: string | null; address: string | null;
  notes: string | null; totalDebt: number; createdAt: string;
};

type Debt = {
  id: number; customerId: number; customerName: string; customerPhone: string;
  amount: number; paidAmount: number; remaining: number; description: string | null;
  status: string; createdAt: string; dueDate: string | null;
};

export default function CustomersPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", address: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [payCustomer, setPayCustomer] = useState<Customer | null>(null);
  const [payMode, setPayMode] = useState<"full" | "partial">("full");
  const [paying, setPaying] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"cash" | "card" | "transfer">("cash");

  const load = () => {
    if (!venueId) return;
    Promise.all([
      apiFetch<Customer[]>(`/api/venues/${venueId}/customers`),
      apiFetch<Debt[]>(`/api/venues/${venueId}/debts`),
    ]).then(([c, d]) => { setCustomers(c); setDebts(d); }).finally(() => setLoading(false));
  };

  const live = useLive();
  useEffect(load, [venueId, live]);

  const totalDebt = exactSum(customers.map(c => c.totalDebt));
  const debtorsCount = customers.filter(c => c.totalDebt > 0).length;

  const filtered = useMemo(() => {
    if (!search) return customers;
    const q = search.toLowerCase();
    return customers.filter(c => c.name.toLowerCase().includes(q) || c.phone?.includes(q));
  }, [customers, search]);

  const pag = useTablePagination(filtered);

  const openAdd = () => { setEditId(null); setForm({ name: "", phone: "", address: "", notes: "" }); setModal(true); };
  const openEdit = (c: Customer) => {
    setForm({ name: c.name, phone: c.phone ?? "", address: c.address || "", notes: c.notes || "" });
    setEditId(c.id); setModal(true);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !(editId ? phoneValid(form.phone) : phoneReady(form.phone)) || !venueId) return;
    setSaving(true);
    try {
      if (editId) {
        await apiFetch(`/api/venues/${venueId}/customers/${editId}`, { method: "PUT", body: JSON.stringify(form) });
        toast({ title: tr("Mijoz yangilandi") });
      } else {
        await apiFetch(`/api/venues/${venueId}/customers`, { method: "POST", body: JSON.stringify(form) });
        toast({ title: tr("Mijoz qo'shildi") });
      }
      setModal(false); load();
    } catch (err: any) { toast({ title: tr("Xato"), description: err.message, variant: "destructive" }); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!venueId || !confirm(tr("Mijozni o'chirmoqchimisiz?"))) return;
    try { await apiFetch(`/api/venues/${venueId}/customers/${id}`, { method: "DELETE" }); toast({ title: tr("Mijoz o'chirildi") }); load(); }
    catch (err: any) { toast({ title: tr("Xato"), description: err.message, variant: "destructive" }); }
  };

  const openPay = (c: Customer) => { setPayCustomer(c); setPayMode("full"); setPayAmount(""); setPayMethod("cash"); };

  const payValue = !payCustomer ? 0 : payMode === "full" ? payCustomer.totalDebt : Number(payAmount) || 0;
  const payTooMuch = !!payCustomer && payValue > payCustomer.totalDebt;

  const handlePay = async () => {
    if (!payCustomer || !venueId || payValue <= 0 || payTooMuch) return;
    setPaying(true);
    try {
      const res = await apiFetch<{ paid: number; remaining: number }>(`/api/venues/${venueId}/customers/${payCustomer.id}/pay-debt`, {
        method: "POST", body: JSON.stringify({ amount: payValue, method: payMethod }),
      });
      toast({ title: tr("To'lov qabul qilindi"), description: res.remaining > 0 ? tr("Qolgan qarz: {0}", fmt(res.remaining)) : tr("Qarz to'liq yopildi") });
      setPayCustomer(null);
      load();
    } catch (err: any) { toast({ title: tr("Xato"), description: err.message, variant: "destructive" }); }
    finally { setPaying(false); }
  };

  const customerDebts = (customerId: number) => debts.filter(d => d.customerId === customerId && d.status !== "paid");

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Users className="h-6 w-6" />{" "}{tr("Mijozlar")}
        </h1>
        <Button onClick={openAdd} className="bg-primary hover:bg-primary/90">
          <Plus className="h-4 w-4 mr-1" />{" "}{tr("Yangi mijoz")}
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <Card><CardContent className="p-4"><div className="text-sm text-muted-foreground">{tr("Jami mijozlar")}</div><div className="text-2xl font-bold">{customers.length}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-sm text-muted-foreground">{tr("Qarzdorlar")}</div><div className="text-2xl font-bold text-red-500">{debtorsCount}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-sm text-muted-foreground">{tr("Jami qarz")}</div><Money value={totalDebt} size={1.5} className="text-red-500" /></CardContent></Card>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder={tr("Nomi yoki telefon...")} value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
      </div>

      {filtered.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground"><Users className="h-10 w-10 mx-auto mb-2 opacity-30" />{tr("Mijoz topilmadi")}</CardContent></Card>
      ) : (
        <>
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-3 font-medium">{tr("ID")}</th>
                      <th className="text-left p-3 font-medium">{tr("Ism")}</th>
                      <th className="text-left p-3 font-medium">{tr("Telefon")}</th>
                      <th className="text-left p-3 font-medium">{tr("Manzil")}</th>
                      <th className="text-left p-3 font-medium">{tr("Qarz")}</th>
                      <th className="text-left p-3 font-medium">{tr("Qo'shilgan")}</th>
                      <th className="text-right p-3 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pag.paginated.map((c, i) => {
                      const cDebts = customerDebts(c.id);
                      const isExpanded = expandedId === c.id;
                      return (
                        <Fragment key={c.id}>
                          <tr className={`border-b hover:bg-muted/30 ${c.totalDebt > 0 ? "cursor-pointer" : ""}`} onClick={() => c.totalDebt > 0 && setExpandedId(isExpanded ? null : c.id)}>
                            <td className="p-3 font-mono text-muted-foreground">{formatId(c.id)}</td>
                            <td className="p-3 font-medium">{c.name}</td>
                            <td className="p-3">{c.phone ? <a href={`tel:+998${localPhone(c.phone)}`} className="text-primary hover:underline" onClick={e => e.stopPropagation()}>+998{localPhone(c.phone)}</a> : "—"}</td>
                            <td className="p-3 max-w-[200px] truncate">{c.address || "—"}</td>
                            <td className="p-3">
                              {c.totalDebt > 0 ? (
                                <span className="inline-flex items-center gap-1 text-red-500 font-medium">
                                  {fmt(c.totalDebt)} {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                </span>
                              ) : <span className="text-emerald-500">0</span>}
                            </td>
                            <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">{new Date(c.createdAt).toLocaleDateString("uz-UZ")}</td>
                            <td className="p-3 text-right" onClick={e => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-1">
                                {c.totalDebt > 0 && (
                                  <Button size="sm" className="h-7 text-xs bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => openPay(c)}>
                                    <Banknote className="h-3.5 w-3.5 mr-1" />{" "}{tr("To'lov")}
                                  </Button>
                                )}
                                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(c)}><Edit2 className="h-3.5 w-3.5" /></Button>
                                {(user?.role as string) === "shop_admin" && <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(c.id)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                              </div>
                            </td>
                          </tr>
                          {isExpanded && cDebts.length > 0 && (
                            <tr>
                              <td colSpan={7} className="bg-red-50/50 dark:bg-red-950/10 p-3">
                                <div className="text-xs font-medium text-muted-foreground mb-2">{tr("Faol qarzlar:")}</div>
                                <div className="space-y-2">
                                  {cDebts.map(d => (
                                    <div key={d.id} className="flex items-center justify-between bg-card rounded-lg border p-3">
                                      <div>
                                        <div className="font-medium text-sm">{fmt(d.remaining)} <span className="text-xs text-muted-foreground">/ {fmt(d.amount)}</span></div>
                                        {d.description && <div className="text-xs text-muted-foreground">{d.description}</div>}
                                        <div className="text-xs text-muted-foreground">{new Date(d.createdAt).toLocaleDateString("uz-UZ")}</div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
          <TablePagination {...pag} />
        </>
      )}

      {payCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setPayCustomer(null)} />
          <div className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-sm mx-4">
            <div className="flex items-center justify-between p-4 border-b">
              <h3 className="font-bold text-lg">{tr("Qarzni to'lash")}</h3>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setPayCustomer(null)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex justify-between items-center">
                <span className="font-medium">{payCustomer.name}</span>
                <span className="font-bold text-red-500">{fmt(payCustomer.totalDebt)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant={payMode === "full" ? "default" : "outline"} onClick={() => setPayMode("full")}>{tr("To'liq")}</Button>
                <Button variant={payMode === "partial" ? "default" : "outline"} onClick={() => setPayMode("partial")}>{tr("Qisman")}</Button>
              </div>
              {payMode === "partial" && (
                <div>
                  <Input type="number" min="0" step="0.01" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder={tr("To'lov summasi")} className="bg-input text-foreground border-border" autoFocus />
                  {payTooMuch && <div className="text-xs text-red-500 mt-1">{tr("To'lov qarzdan ko'p bo'lmasin")}</div>}
                </div>
              )}
              <div>
                <div className="text-sm font-medium mb-1">{tr("To'lov turi")}</div>
                <div className="grid grid-cols-3 gap-2">
                  {([["cash", tr("Naqd")], ["card", tr("Karta")], ["transfer", tr("O'tkazma")]] as const).map(([key, label]) => (
                    <Button key={key} aria-pressed={payMethod === key} variant={payMethod === key ? "default" : "outline"} onClick={() => setPayMethod(key)}>{label}</Button>
                  ))}
                </div>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{tr("To'lovdan keyin qoladi:")}</span>
                <span className="font-medium">{fmt(Math.max(0, payCustomer.totalDebt - payValue))}</span>
              </div>
              <Button onClick={handlePay} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground" disabled={paying || payValue <= 0 || payTooMuch}>
                {paying ? tr("Saqlanmoqda...") : tr("To'lash: {0}", fmt(payValue))}
              </Button>
            </div>
          </div>
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setModal(false)} />
          <div className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md mx-4">
            <div className="flex items-center justify-between p-4 border-b">
              <h3 className="font-bold text-lg">{editId ? tr("Mijozni tahrirlash") : tr("Yangi mijoz")}</h3>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setModal(false)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-sm font-medium flex items-center gap-1 mb-1"><Users className="h-3.5 w-3.5" />{" "}{tr("Ism *")}</label>
                <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder={tr("Mijoz ismi")} className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium flex items-center gap-1 mb-1"><Phone className="h-3.5 w-3.5" />{" "}{tr("Telefon *")}</label>
                <PhoneInput value={form.phone} onChange={phone => setForm({ ...form, phone })} />
              </div>
              <div>
                <label className="text-sm font-medium flex items-center gap-1 mb-1"><MapPin className="h-3.5 w-3.5" />{" "}{tr("Manzil")}</label>
                <Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder={tr("Manzil")} className="bg-input border-input" />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{tr("Izoh")}</label>
                <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder={tr("Izoh...")} className="w-full rounded-md border border-input bg-input px-3 py-2 text-sm resize-none h-16" />
              </div>
              <Button onClick={handleSave} className="w-full bg-primary hover:bg-primary/90" disabled={saving || !form.name.trim() || !(editId ? phoneValid(form.phone) : phoneReady(form.phone))}>
                {saving ? tr("Saqlanmoqda...") : editId ? tr("Saqlash") : tr("Qo'shish")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

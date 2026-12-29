import { Money } from "@/components/money";
import { exactSum, formatMoney } from "@/lib/money";
import { useLive } from "@/lib/live";
import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { CreditCard, Search, DollarSign, Plus, Building2, CalendarDays, Pencil } from "lucide-react";
import { LOCALE, tr } from "@/lib/i18n";

const fmt = formatMoney;

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString(LOCALE, { day: "2-digit", month: "short", year: "numeric" });
}

function fmtDateTime(d: string) {
  return new Date(d).toLocaleDateString(LOCALE, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

type Payment = {
  id: number;
  venueId: number;
  subscriptionId: number | null;
  amount: number;
  currency: string;
  status: string;
  paymentMethod: string | null;
  billingCycle: string;
  notes: string | null;
  paidAt: string | null;
  createdAt: string;
  venueName: string | null;
};

type Venue = { id: number; name: string; type: string };

type TariffPlan = {
  id: number; name: string; monthlyPrice: number; yearlyPrice: number;
};

type VenueSubscription = {
  endDate: string;
  id: number; venueId: number; tariffPlanId: number;
  billingCycle: string; status: string;
  tariffPlan: TariffPlan | null;
};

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
  return res.json();
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    paid: "bg-green-500/10 text-green-400",
    pending: "bg-yellow-500/10 text-yellow-400",
    failed: "bg-red-500/10 text-red-400",
    refunded: "bg-purple-500/10 text-purple-400",
    active: "bg-green-500/10 text-green-400",
    expired: "bg-red-500/10 text-red-400",
    cancelled: "bg-zinc-500/10 text-muted-foreground",
    trial: "bg-blue-500/10 text-blue-400",
  };
  const labels: Record<string, string> = {
    paid: tr("To'langan"), pending: tr("Kutilmoqda"), failed: tr("Muvaffaqiyatsiz"), refunded: tr("Qaytarilgan"),
    active: tr("Faol"), expired: tr("Muddati o'tgan"), cancelled: tr("Bekor qilingan"), trial: tr("Sinov"),
  };
  return (
    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${styles[status] || "bg-zinc-500/10 text-muted-foreground"}`}>
      {labels[status] || status}
    </span>
  );
}

export default function OwnerPayments() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const { toast } = useToast();

  const load = () => apiFetch<Payment[]>("/api/payments").then(setPayments);

  const live = useLive();
  useEffect(() => { load().catch(console.error).finally(() => setLoading(false)); }, [live]);

  const filtered = payments.filter((p) => {
    const q = search.toLowerCase();
    if (q && !p.venueName?.toLowerCase().includes(q)) return false;
    if (statusFilter !== "all" && p.status !== statusFilter) return false;
    return true;
  });

  const { paginated: paged, resetPage, ...pag } = useTablePagination(filtered);
  const totalAmount = exactSum(filtered.map(p => p.amount));

  useEffect(() => { resetPage(); }, [search, statusFilter]);

  const openCreate = () => { setEditingPayment(null); setDialogOpen(true); };
  const openEdit = (p: Payment) => { setEditingPayment(p); setDialogOpen(true); };

  const handleSaved = () => {
    setDialogOpen(false);
    setEditingPayment(null);
    load().catch(console.error);
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-muted-foreground">{tr("Yuklanmoqda...")}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{tr("To'lovlar")}</h1>
          <p className="text-muted-foreground mt-1">{tr("Barcha to'lovlar tarixi")}</p>
        </div>
        <Button onClick={openCreate} className="bg-primary hover:bg-primary/90">
          <Plus className="h-4 w-4 mr-1" />{" "}{tr("Yangi to'lov")}
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">{tr("Jami to'lovlar")}</CardTitle>
          </CardHeader>
          <CardContent><div className="text-lg font-bold text-foreground">{tr("{0} ta", payments.length)}</div></CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">{tr("Umumiy summa")}</CardTitle>
          </CardHeader>
          <CardContent><Money value={totalAmount} size={1.125} className="text-green-400" /></CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">{tr("To'langan")}</CardTitle>
          </CardHeader>
          <CardContent><div className="text-lg font-bold text-foreground">{tr("{0} ta", payments.filter((p) => p.status === "paid").length)}</div></CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">{tr("Kutilayotgan")}</CardTitle>
          </CardHeader>
          <CardContent><div className="text-lg font-bold text-yellow-400">{tr("{0} ta", payments.filter((p) => p.status === "pending").length)}</div></CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder={tr("Korxona nomi bo'yicha qidirish...")} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 bg-input border-input" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-44 bg-input border-input">
            <SelectValue placeholder={tr("Holat")} />
          </SelectTrigger>
          <SelectContent className="bg-input border-input">
            <SelectItem value="all">{tr("Barcha holatlar")}</SelectItem>
            <SelectItem value="paid">{tr("To'langan")}</SelectItem>
            <SelectItem value="pending">{tr("Kutilmoqda")}</SelectItem>
            <SelectItem value="failed">{tr("Muvaffaqiyatsiz")}</SelectItem>
            <SelectItem value="refunded">{tr("Qaytarilgan")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Payments Table */}
      <Card className="bg-card border-border">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-foreground text-sm">{tr("To'lovlar ro'yxati")}</CardTitle>
          <CreditCard className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent className="p-0">
          {paged.length === 0 ? (
            <p className="text-muted-foreground text-sm py-8 text-center">{tr("To'lovlar topilmadi")}</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">#</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Korxona")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Summa")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Sikl")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("To'lov usuli")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Sana")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Holat")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Amallar")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((p) => (
                      <tr key={p.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-3 text-muted-foreground text-xs">{p.id}</td>
                        <td className="px-4 py-3">
                          <a href={`/owner/venues/${p.venueId}`} className="font-medium text-foreground hover:text-primary transition-colors">
                            {p.venueName || `#${p.venueId}`}
                          </a>
                        </td>
                        <td className="px-4 py-3"><span className="font-semibold text-foreground">{fmt(p.amount)}</span></td>
                        <td className="px-4 py-3 text-muted-foreground">{p.billingCycle === "yearly" ? tr("Yillik") : tr("Oylik")}</td>
                        <td className="px-4 py-3 text-muted-foreground">{p.paymentMethod || "—"}</td>
                        <td className="px-4 py-3 text-muted-foreground">{fmtDateTime(p.createdAt)}</td>
                        <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                        <td className="px-4 py-3">
                          {p.status !== "paid" ? (
                            <button onClick={() => openEdit(p)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <TablePagination {...pag} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Payment Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(v) => { if (!v) { setEditingPayment(null); setDialogOpen(false); } }}>
        <DialogContent className="bg-card border-border max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-foreground">
              {editingPayment ? tr("To'lovni tahrirlash") : tr("Yangi to'lov qo'shish")}
            </DialogTitle>
          </DialogHeader>
          <PaymentForm key={editingPayment?.id || "new"} payment={editingPayment} onSuccess={handleSaved} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PaymentForm({ payment, onSuccess }: { payment: Payment | null; onSuccess: () => void }) {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [venueQuery, setVenueQuery] = useState("");
  const [selectedVenue, setSelectedVenue] = useState<Venue | null>(null);
  const [subscription, setSubscription] = useState<VenueSubscription | null>(null);
  const [amount, setAmount] = useState("");
  const [billingCycle, setBillingCycle] = useState("monthly");
  const [status, setStatus] = useState("paid");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [extend, setExtend] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingError, setSavingError] = useState<string | null>(null);
  const { toast } = useToast();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isEdit = !!payment;

  useEffect(() => {
    apiFetch<Venue[]>("/api/venues").then((v) => {
      setVenues(v);
      if (payment) {
        const match = v.find((x) => x.id === payment.venueId);
        if (match) {
          setSelectedVenue(match);
          setVenueQuery(match.name);
        }
        setAmount(String(payment.amount));
        setBillingCycle(payment.billingCycle);
        setStatus(payment.status);
        setPaymentMethod(payment.paymentMethod || "none");
        setNotes(payment.notes || "");
        loadSubscription(payment.venueId).catch(() => {});
      }
    }).catch(() => {});
  }, [payment]);

  const filteredVenues = venues.filter((v) =>
    v.name.toLowerCase().includes(venueQuery.toLowerCase())
  );

  // Tugagan yoki 7 kundan kam qolgan obuna to'lov bilan uzayadi; yangi ochilganining birinchi oyi allaqachon hisoblangan
  const loadSubscription = async (venueId: number) => {
    const s = await apiFetch<VenueSubscription | null>(`/api/venues/${venueId}/subscription`);
    setSubscription(s);
    if (s) setExtend(new Date(s.endDate).getTime() - Date.now() <= 7 * 86_400_000);
    return s;
  };

  const selectVenue = (v: Venue) => {
    setSelectedVenue(v);
    setVenueQuery(v.name);
    if (!isEdit) {
      loadSubscription(v.id).then((s) => {
        if (s?.tariffPlan) {
          setBillingCycle(s.billingCycle);
          setAmount(String(s.billingCycle === "yearly" ? s.tariffPlan.yearlyPrice : s.tariffPlan.monthlyPrice));
        }
      }).catch(() => {});
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVenue) return;
    setSaving(true);
    setSavingError(null);
    try {
      const body = {
        venueId: selectedVenue.id,
        subscriptionId: subscription?.id ?? null,
        amount: Number(amount),
        currency: "UZS",
        status,
        paymentMethod: paymentMethod === "none" ? null : paymentMethod,
        billingCycle,
        notes: notes || null,
        extendSubscription: subscription ? extend : null,
      };
      if (isEdit) {
        await apiFetch(`/api/payments/${payment!.id}`, { method: "PATCH", body: JSON.stringify(body) });
        toast({ title: tr("To'lov yangilandi") });
      } else {
        await apiFetch("/api/payments", { method: "POST", body: JSON.stringify(body) });
        toast({ title: tr("To'lov qo'shildi") });
      }
      onSuccess();
    } catch (e: any) {
      const msg = e.message || tr("Xatolik yuz berdi");
      setSavingError(msg);
      toast({ title: tr("Xatolik"), description: msg, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Venue Search */}
      <div className="space-y-2 relative">
        <Label className="text-foreground">{tr("Korxona")}</Label>
        <Input
          placeholder={tr("Korxona nomini yozing...")}
          value={venueQuery}
          onChange={(e) => { setVenueQuery(e.target.value); setSelectedVenue(null); setSubscription(null); }}
          className="bg-input border-input"
        />
        {venueQuery && !selectedVenue && filteredVenues.length > 0 && (
          <div ref={dropdownRef} className="absolute z-50 top-full mt-1 w-full bg-card border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto">
            {filteredVenues.map((v) => (
              <button key={v.id} type="button" onClick={() => selectVenue(v)}
                className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-accent transition-colors flex items-center gap-2">
                <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                {v.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Selected Venue Info */}
      {subscription && (
        <div className="p-3 bg-muted/20 rounded-lg border border-border">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <CalendarDays className="h-3 w-3" />
            {tr("Obuna:")}{" "}<span className="font-medium text-foreground">{subscription.tariffPlan?.name || "—"}</span>
            <span>· {new Date(subscription.endDate).getTime() > Date.now() ? tr("tugaydi") : tr("tugagan")}: {new Date(subscription.endDate).toLocaleDateString("ru-RU")}</span>
          </p>
          {status === "paid" && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={extend} onChange={(e) => setExtend(e.target.checked)} />
              {tr("Shu to'lov bilan obuna {0} uzaysin", billingCycle === "yearly" ? tr("1 yilga") : tr("1 oyga"))}
            </label>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label className="text-foreground">{tr("Summa (so'm)")}</Label>
          <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required className="bg-input border-input" />
        </div>
        <div className="space-y-2">
          <Label className="text-foreground">{tr("To'lov sikli")}</Label>
          <Select value={billingCycle} onValueChange={setBillingCycle}>
            <SelectTrigger className="bg-input border-input">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-input border-input">
              <SelectItem value="monthly">{tr("Oylik")}</SelectItem>
              <SelectItem value="yearly">{tr("Yillik")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label className="text-foreground">{tr("Holat")}</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="bg-input border-input">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-input border-input">
              <SelectItem value="paid">{tr("To'langan")}</SelectItem>
              <SelectItem value="pending">{tr("Kutilmoqda")}</SelectItem>
              <SelectItem value="failed">{tr("Muvaffaqiyatsiz")}</SelectItem>
              <SelectItem value="refunded">{tr("Qaytarilgan")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label className="text-foreground">{tr("To'lov usuli")}</Label>
          <Select value={paymentMethod} onValueChange={setPaymentMethod}>
            <SelectTrigger className="bg-input border-input">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-input border-input">
              <SelectItem value="cash">{tr("Naqd")}</SelectItem>
              <SelectItem value="card">{tr("Karta")}</SelectItem>
              <SelectItem value="transfer">{tr("Pul o'tkazmasi")}</SelectItem>
              <SelectItem value="click">{tr("Click")}</SelectItem>
              <SelectItem value="payme">{tr("Payme")}</SelectItem>
              <SelectItem value="uzum">{tr("Uzum")}</SelectItem>
              <SelectItem value="none">{tr("Ko'rsatilmagan")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label className="text-foreground">{tr("Izoh")}</Label>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("Qo'shimcha ma'lumot...")} className="bg-input border-input" />
      </div>

      {savingError && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-sm text-red-400">
          {savingError}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onSuccess} disabled={saving}>{tr("Bekor qilish")}</Button>
        <Button type="submit" disabled={saving || !selectedVenue || !amount} className="bg-primary hover:bg-primary/90">
          {saving ? tr("Saqlanmoqda...") : isEdit ? tr("Yangilash") : tr("To'lovni qo'shish")}
        </Button>
      </div>
    </form>
  );
}

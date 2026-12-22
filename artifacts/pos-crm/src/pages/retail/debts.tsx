import { useState, useEffect } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  BookOpen, Search, AlertTriangle, CheckCircle2, Banknote,
  User, Calendar,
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

type Debt = {
  id: number;
  customerId: number;
  customerName: string;
  customerPhone: string;
  amount: number;
  paidAmount: number;
  remaining: number;
  description: string | null;
  status: string;
  createdAt: string;
  dueDate: string | null;
};

export default function Debts() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [debts, setDebts] = useState<Debt[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "paid">("all");
  const [payingId, setPayingId] = useState<number | null>(null);
  const [payAmount, setPayAmount] = useState("");

  const load = () => {
    if (!venueId) return;
    apiFetch<Debt[]>(`/api/venues/${venueId}/debts`)
      .then(setDebts)
      .finally(() => setLoading(false));
  };

  useEffect(load, [venueId]);

  const handlePay = async (debtId: number) => {
    if (!payAmount || !venueId) return;
    try {
      await apiFetch(`/api/venues/${venueId}/debts/${debtId}/pay`, {
        method: "POST",
        body: JSON.stringify({ amount: Number(payAmount) }),
      });
      toast({ title: "To'lov qabul qilindi" });
      setPayingId(null);
      setPayAmount("");
      load();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const totalDebt = debts.filter(d => d.status !== "paid").reduce((sum, d) => sum + d.remaining, 0);
  const activeCount = debts.filter(d => d.status !== "paid").length;

  const filtered = debts.filter(d => {
    if (filter === "active" && d.status === "paid") return false;
    if (filter === "paid" && d.status !== "paid") return false;
    if (search && !d.customerName.toLowerCase().includes(search.toLowerCase()) && !d.customerPhone.includes(search)) return false;
    return true;
  });

  const pag = useTablePagination(filtered);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Qarz Daftar</h1>
          <p className="text-sm text-muted-foreground">{activeCount} ta faol qarz</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">Jami qarz</div>
            <div className="text-2xl font-bold text-red-500">{fmt(totalDebt)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">Faol qarzlar</div>
            <div className="text-2xl font-bold">{activeCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">To'langan</div>
            <div className="text-2xl font-bold text-emerald-500">{debts.filter(d => d.status === "paid").length}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex gap-2 items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Mijoz nomi yoki telefon..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
        <div className="flex gap-1">
          {(["all", "active", "paid"] as const).map(f => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
              {f === "all" ? "Barchasi" : f === "active" ? "Faol" : "To'langan"}
            </Button>
          ))}
        </div>
      </div>

      {/* Debts list */}
      {filtered.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground">
          <BookOpen className="h-10 w-10 mx-auto mb-2 opacity-30" />
          Qarz topilmadi
        </CardContent></Card>
      ) : (
        <>
        <div className="space-y-3">
          {pag.paginated.map(d => (
            <Card key={d.id} className={d.status === "paid" ? "opacity-60" : ""}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`h-10 w-10 rounded-full flex items-center justify-center ${d.status === "paid" ? "bg-emerald-500/10" : "bg-red-500/10"}`}>
                      {d.status === "paid" ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : <AlertTriangle className="h-5 w-5 text-red-500" />}
                    </div>
                    <div>
                      <div className="font-medium flex items-center gap-2">
                        <User className="h-3 w-3" /> {d.customerName}
                      </div>
                      <div className="text-xs text-muted-foreground">{d.customerPhone}</div>
                      {d.description && <div className="text-xs text-muted-foreground mt-0.5">{d.description}</div>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-lg">{fmt(d.remaining)}</div>
                    {d.paidAmount > 0 && (
                      <div className="text-xs text-emerald-500">To'langan: {fmt(d.paidAmount)}</div>
                    )}
                    <div className="text-xs text-muted-foreground flex items-center gap-1 justify-end mt-1">
                      <Calendar className="h-3 w-3" /> {new Date(d.createdAt).toLocaleDateString("uz-UZ")}
                    </div>
                  </div>
                </div>

                {d.status !== "paid" && (
                  <div className="mt-3 pt-2 border-t">
                    {payingId === d.id ? (
                      <div className="flex gap-2">
                        <Input
                          type="number"
                          value={payAmount}
                          onChange={e => setPayAmount(e.target.value)}
                          placeholder={`Max: ${d.remaining}`}
                          className="flex-1 h-8"
                          autoFocus
                        />
                        <Button size="sm" onClick={() => handlePay(d.id)} disabled={!payAmount || Number(payAmount) <= 0}>
                          Tasdiqlash
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => { setPayingId(null); setPayAmount(""); }}>
                          Bekor
                        </Button>
                      </div>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => setPayingId(d.id)}>
                        <Banknote className="h-3 w-3 mr-1" /> To'lov qabul qilish
                      </Button>
                    )}
                  </div>
                )}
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

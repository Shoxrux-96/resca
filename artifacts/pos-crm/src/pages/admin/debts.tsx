import { Money } from "@/components/money";
import { exactSum, formatMoney, roundTiyin } from "@/lib/money";
import { errorText } from "@/lib/api";
import { useState } from "react";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import {
  useListDebts,
  usePayDebt,
  getListDebtsQueryKey,
  type Debt,
} from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Receipt, Phone, CheckCircle, AlertCircle, Clock, Search, Wallet } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { tr } from "@/lib/i18n";

const fmt = formatMoney;

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("uz-UZ", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export default function AdminDebts() {
  const { user } = useAuth();
  const venueId = user?.venueId ?? 0;
  const { data: debts, isLoading } = useListDebts(venueId, {
    query: { enabled: !!venueId, queryKey: getListDebtsQueryKey(venueId) },
  });
  const payDebt = usePayDebt();
  const qc = useQueryClient();
  const { toast } = useToast();

  const [payingDebt, setPayingDebt] = useState<Debt | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [filter, setFilter] = useState<"unpaid" | "partial" | "all" | "paid">("unpaid");
  const [search, setSearch] = useState("");

  const filtered = (debts ?? []).filter((d) => {
    const matchFilter =
      filter === "all" ? true :
      filter === "unpaid" ? (d.status === "unpaid" || d.status === "partial") :
      d.status === filter;
    const matchSearch = search.length === 0 || d.customerName.toLowerCase().includes(search.toLowerCase());
    return matchFilter && matchSearch;
  });

  const pag = useTablePagination(filtered);

  const totalUnpaid = exactSum((debts ?? [])
    .filter((d) => d.status !== "paid")
    .map(d => d.remaining ?? d.amount));

  const unpaidCount = (debts ?? []).filter((d) => d.status === "unpaid").length;
  const partialCount = (debts ?? []).filter((d) => d.status === "partial").length;
  const paidCount = (debts ?? []).filter((d) => d.status === "paid").length;

  const handlePay = () => {
    if (!payingDebt) return;
    const amount = Number(payAmount);
    if (!amount || amount <= 0) {
      toast({ title: tr("Miqdorni kiriting"), variant: "destructive" });
      return;
    }
    const maxPay = payingDebt.remaining ?? payingDebt.amount;
    if (amount > maxPay) {
      toast({ title: tr("Maksimal to'lov: {0}", fmt(maxPay)), variant: "destructive" });
      return;
    }

    payDebt.mutate(
      { venueId, id: payingDebt.id, data: { amount } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListDebtsQueryKey(venueId) });
          setPayingDebt(null);
          setPayAmount("");
          toast({ title: tr("✅ To'lov qabul qilindi") });
        },
        onError: (err: unknown) => toast({ title: errorText(err), variant: "destructive" }),
      }
    );
  };

  const statusBadge = (status: string) => {
    if (status === "paid")
      return <Badge className="bg-green-600/20 text-green-400 border-green-500/40 text-xs">{tr("✓ To'langan")}</Badge>;
    if (status === "partial")
      return <Badge className="bg-yellow-600/20 text-yellow-400 border-yellow-500/40 text-xs">{tr("◑ Qisman")}</Badge>;
    return <Badge className="bg-red-600/20 text-red-400 border-red-500/40 text-xs">{tr("✕ To'lanmagan")}</Badge>;
  };

  const filterBtns = [
    { key: "unpaid" as const, label: tr("Qarzdorlar"), count: unpaidCount + partialCount, color: "text-red-400" },
    { key: "partial" as const, label: tr("Qisman"), count: partialCount, color: "text-yellow-400" },
    { key: "paid" as const, label: tr("To'langan"), count: paidCount, color: "text-green-400" },
    { key: "all" as const, label: tr("Barchasi"), count: debts?.length ?? 0, color: "text-muted-foreground" },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">{tr("Qarz Daftar")}</h1>
        <p className="text-muted-foreground mt-1">{tr("Qarzga savdo qilgan mijozlar ro'yxati")}</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">{tr("Jami qarzdorlar")}</span>
              <AlertCircle className="h-3.5 w-3.5 text-red-500" />
            </div>
            <p className="text-xl font-bold text-red-400">{tr("{0} ta", unpaidCount + partialCount)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">{tr("Jami qarz summasi")}</span>
              <Wallet className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <Money value={totalUnpaid} className="text-amber-400" />
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">{tr("To'langan")}</span>
              <CheckCircle className="h-3.5 w-3.5 text-green-500" />
            </div>
            <p className="text-xl font-bold text-green-400">{tr("{0} ta", paidCount)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex gap-1.5 flex-wrap">
          {filterBtns.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors active:scale-95 ${
                filter === f.key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
              <span className={`ml-1 ${filter === f.key ? "text-primary-foreground" : f.color}`}>({f.count})</span>
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("Mijoz nomi bo'yicha qidirish...")}
            className="pl-9 bg-input border-input text-foreground h-9 text-sm"
          />
        </div>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="text-muted-foreground text-center py-10">{tr("Yuklanmoqda...")}</div>
      ) : !filtered.length ? (
        <Card className="bg-card border-border">
          <CardContent className="py-14 text-center">
            <Receipt className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">{filter === "unpaid" ? tr("Qarzdor mijozlar yo'q") : tr("Yozuv topilmadi")}</p>
          </CardContent>
        </Card>
      ) : (
        <>
        <div className="space-y-2">
          {pag.paginated.map((d) => {
            const remaining = d.remaining ?? d.amount;
            const pct = d.amount > 0 ? ((d.paidAmount ?? 0) / d.amount) * 100 : 0;
            return (
              <Card key={d.id} className={`border transition-colors ${d.status === "paid" ? "bg-card/50 border-border/50" : "bg-card border-border hover:border-border"}`}>
                <CardContent className="py-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <p className="font-semibold text-foreground">{d.customerName}</p>
                        {statusBadge(d.status)}
                      </div>
                      {d.customerPhone && (
                        <p className="text-sm text-muted-foreground flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {d.customerPhone}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {tr("Buyurtma #{0} · {1}", d.orderId, fmtDate(d.createdAt))}
                      </p>

                      {/* Progress bar for partial payments */}
                      {d.status === "partial" && d.amount > 0 && (
                        <div className="mt-2">
                          <div className="flex justify-between text-xs text-muted-foreground mb-1">
                            <span>{tr("To'landi: {0}", fmt(d.paidAmount ?? 0))}</span>
                            <span>{Math.round(pct)}%</span>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-yellow-500 rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-xs text-muted-foreground">{tr("Jami:")}</p>
                      <p className="text-sm text-foreground font-medium">{fmt(d.amount)}</p>
                      {d.status !== "paid" && (
                        <>
                          <p className="text-xs text-muted-foreground mt-1">{tr("Qoldi:")}</p>
                          <p className="text-lg font-bold text-red-400">{fmt(remaining)}</p>
                        </>
                      )}
                      {d.status === "paid" && (
                        <p className="text-sm text-green-400 mt-1">{tr("✓ To'liq to'landi")}</p>
                      )}
                      {d.status !== "paid" && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setPayingDebt(d);
                            setPayAmount(String(remaining));
                          }}
                          variant="success"
                          className="mt-2 text-xs h-8"
                        >
                          <CheckCircle className="h-3 w-3 mr-1" />
                          {tr("To'lash")}
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
        <TablePagination {...pag} />
        </>
      )}

      {/* Pay Dialog */}
      <Dialog open={!!payingDebt} onOpenChange={() => { setPayingDebt(null); setPayAmount(""); }}>
        <DialogContent className="bg-card border-border text-foreground max-w-sm">
          <DialogHeader>
            <DialogTitle>{tr("Qarz To'lash")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-3 bg-muted rounded-lg space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{tr("Mijoz:")}</span>
                <span className="text-foreground font-medium">{payingDebt?.customerName}</span>
              </div>
              {payingDebt?.customerPhone && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{tr("Telefon:")}</span>
                  <span className="text-foreground">{payingDebt.customerPhone}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">{tr("Jami qarz:")}</span>
                <span className="text-foreground">{fmt(payingDebt?.amount ?? 0)}</span>
              </div>
              {(payingDebt?.paidAmount ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{tr("To'langan:")}</span>
                  <span className="text-green-400">{fmt(payingDebt?.paidAmount ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2">
                <span className="text-foreground font-medium">{tr("Qoldiq qarz:")}</span>
                <span className="text-red-400 font-bold">{fmt(payingDebt?.remaining ?? 0)}</span>
              </div>
            </div>

            <div>
              <Label className="text-foreground">{tr("To'lov miqdori (so'm)")}</Label>
              <Input
                type="number"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                max={payingDebt?.remaining ?? payingDebt?.amount}
                placeholder={tr("Miqdorni kiriting")}
                className="bg-input border-input mt-1.5 text-foreground"
              />
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setPayAmount(String(payingDebt?.remaining ?? 0))}
                  className="text-xs text-primary hover:text-primary underline"
                >
                  {tr("To'liq to'lash")}
                </button>
                <span className="text-muted-foreground">·</span>
                <button
                  onClick={() => setPayAmount(String(roundTiyin((payingDebt?.remaining ?? 0) / 2)))}
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                >
                  {tr("Yarmini to'lash")}
                </button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setPayingDebt(null); setPayAmount(""); }} className="text-muted-foreground">
              {tr("Bekor")}
            </Button>
            <Button
              onClick={handlePay}
              disabled={!payAmount || Number(payAmount) <= 0 || payDebt.isPending}
              variant="success"
            >
              {payDebt.isPending ? tr("Saqlanmoqda...") : tr("✓ To'lovni Qabul Qilish")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

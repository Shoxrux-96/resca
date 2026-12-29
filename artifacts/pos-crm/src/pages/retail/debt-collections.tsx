import { Money } from "@/components/money";
import { formatMoney } from "@/lib/money";
import { useLive } from "@/lib/live";
import { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { Wallet, Receipt, User } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/i18n";

type Payment = {
  id: number; customerId: number; customerName: string; customerPhone: string | null;
  amount: number; method: string; userId: number | null; userName: string | null; createdAt: string;
};
type Totals = { total: number; cash: number; card: number; transfer: number };
type Collections = Totals & {
  count: number;
  collectors: (Totals & { userId: number | null; userName: string | null; count: number })[];
  payments: Payment[];
};

const fmt = formatMoney;
const collectorName = (name: string | null) => name || tr("Noma'lum");
const METHODS = [["cash", tr("Naqd")], ["card", tr("Karta")], ["transfer", tr("O'tkazma")]] as const;
const methodLabel = (method: string) => METHODS.find(([key]) => key === method)?.[1] ?? method;
const pad = (n: number) => String(n).padStart(2, "0");
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
};
const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function monthRange(day: string): [string, string] {
  const [y, m] = day.split("-").map(Number);
  return [`${day.slice(0, 7)}-01`, `${day.slice(0, 7)}-${pad(new Date(y, m, 0).getDate())}`];
}

export default function DebtCollections({ venueId, day }: { venueId: number; day: string }) {
  const [period, setPeriod] = useState<"day" | "month">("day");
  const [data, setData] = useState<Collections | null>(null);
  const [error, setError] = useState("");
  // undefined = hammasi; null = kim undirgani noma'lum to'lovlar
  const [collector, setCollector] = useState<number | null | undefined>(undefined);

  const live = useLive();
  // Davr almashganda tozalanadi; jonli yangilanishda tanlov va jadval joyida qoladi
  useEffect(() => {
    setData(null);
    setCollector(undefined);
  }, [venueId, day, period]);

  useEffect(() => {
    if (!day) return;
    let active = true;
    const [start, end] = period === "day" ? [day, day] : monthRange(day);
    setError("");
    apiFetch<Collections>(`/api/venues/${venueId}/debt-payments?start=${start}&end=${end}`)
      .then(d => { if (active) setData(d); })
      .catch(err => { if (active) setError(err.message || tr("Ma'lumotni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [venueId, day, period, live]);

  const rows = useMemo(
    () => (data?.payments ?? []).filter(p => collector === undefined || p.userId === collector),
    [data, collector],
  );
  const { paginated, resetPage, ...pag } = useTablePagination(rows);
  const selected = data?.collectors.find(c => c.userId === collector);
  const shown: Totals = (collector === undefined ? data : selected)
    ?? { total: 0, cash: 0, card: 0, transfer: 0 };

  const isDay = period === "day";

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button size="sm" variant={isDay ? "default" : "outline"} onClick={() => setPeriod("day")}>{tr("Kunlik")}</Button>
        <Button size="sm" variant={isDay ? "outline" : "default"} onClick={() => setPeriod("month")}>{tr("Oylik")}</Button>
      </div>

      {error ? (
        <Card><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>
      ) : !data ? (
        <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <Card>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center">
                  <Wallet className="h-5 w-5 text-green-500" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{isDay ? tr("Kunlik undirilgan qarz") : tr("Oylik undirilgan qarz")}</p>
                  <Money value={data.total} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Receipt className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{tr("To'lovlar soni")}</p>
                  <p className="text-xl font-bold">{data.count}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="md:col-span-2 lg:col-span-1">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground truncate">
                  {collector === undefined ? tr("Korxona bo'yicha jami") : tr("{0} topshiradigan jami", collectorName(selected?.userName ?? null))}
                </p>
                <Money value={shown.total} />
                <div className="mt-2 pt-2 border-t space-y-1 text-sm">
                  {METHODS.map(([key, label]) => (
                    <div key={key} className="flex justify-between gap-2">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="font-semibold whitespace-nowrap">{fmt(shown[key])}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="flex items-center gap-2">
            <User className="h-4 w-4 shrink-0 text-muted-foreground" />
            <select
              aria-label={tr("Hodimni tanlash")}
              value={collector === undefined ? "" : String(collector)}
              onChange={e => {
                const v = e.target.value;
                setCollector(v === "" ? undefined : v === "null" ? null : Number(v));
                resetPage();
              }}
              className="h-9 w-full sm:w-64 rounded-md border border-input bg-input text-foreground px-2 text-sm"
            >
              <option value="">{tr("Barcha hodimlar")}</option>
              {data.collectors.map(c => (
                <option key={String(c.userId)} value={String(c.userId)}>{collectorName(c.userName)}</option>
              ))}
            </select>
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-3 font-medium">{tr("Sana")}</th>
                      <th className="text-left p-3 font-medium">{tr("Vaqti")}</th>
                      <th className="text-left p-3 font-medium">{tr("Mijoz")}</th>
                      <th className="text-left p-3 font-medium">{tr("Telefon")}</th>
                      <th className="text-left p-3 font-medium">{tr("Kim undirgan")}</th>
                      <th className="text-left p-3 font-medium">{tr("To'lov turi")}</th>
                      <th className="text-right p-3 font-medium">{tr("Summa")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">
                        {isDay ? tr("Bu kunda qarz undirilmagan") : tr("Bu oyda qarz undirilmagan")}
                      </td></tr>
                    ) : paginated.map(p => (
                      <tr key={p.id} className="border-b hover:bg-muted/30">
                        <td className="p-3 whitespace-nowrap">{fmtDate(p.createdAt)}</td>
                        <td className="p-3 whitespace-nowrap">{fmtTime(p.createdAt)}</td>
                        <td className="p-3 font-medium">{p.customerName}</td>
                        <td className="p-3 whitespace-nowrap">{p.customerPhone ? `+998${p.customerPhone.replace(/^\+998/, "")}` : "—"}</td>
                        <td className="p-3">{collectorName(p.userName)}</td>
                        <td className="p-3">{methodLabel(p.method)}</td>
                        <td className="p-3 text-right font-bold whitespace-nowrap">{fmt(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  {rows.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 bg-muted/30">
                        <td className="p-3 font-bold" colSpan={6}>{tr("Jami:")}</td>
                        <td className="p-3 text-right font-bold text-lg whitespace-nowrap">{fmt(shown.total)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              {rows.length > 0 && <TablePagination {...pag} />}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

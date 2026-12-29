import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { Money } from "@/components/money";
import { TablePagination, useTablePagination } from "@/components/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { formatId } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/money";
import { PAY, deliverySums, isoDay, useMyWork, type Added, type Delivery } from "./my-work";
import { when } from "./order-receipt";
import { PanelState, Section, Stat } from "./panel-kit";
import { tr, trv } from "@/lib/i18n";

type Period = "day" | "month";

function range(day: string, period: Period): [string, string] {
  if (period === "day") return [day, day];
  const [y, m] = day.split("-").map(Number);
  return [`${day.slice(0, 7)}-01`, isoDay(new Date(y, m, 0))];
}

function Deliveries({ rows }: { rows: Delivery[] }) {
  const pag = useTablePagination(rows);
  return (
    <div>
      <Section title={tr("Topshirgan buyurtmalarim ({0})", rows.length)} link={{ href: "/retail/customer-orders", label: tr("Buyurtmalar") }} empty={rows.length ? null : tr("Bu davrda topshirilgan buyurtma yo'q")}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("ID")}</th><th className="p-3 font-medium">{tr("Topshirilgan")}</th><th className="p-3 font-medium">{tr("Mijoz")}</th><th className="p-3 font-medium">{tr("Manzil")}</th><th className="p-3 font-medium">{tr("To'lov")}</th><th className="p-3 text-right font-medium">{tr("Summasi")}</th></tr></thead>
        <tbody>
          {pag.paginated.map(d => (
            <tr key={d.id} className="border-b last:border-0">
              <td className="p-3 font-mono text-muted-foreground">{formatId(d.id)}</td>
              <td className="p-3">{when(d.at)}</td>
              <td className="max-w-40 truncate p-3 font-medium">{d.name}</td>
              <td className="max-w-56 truncate p-3" title={d.address ?? undefined}>{d.address || "—"}</td>
              <td className="p-3">{PAY[d.paymentType] ?? d.paymentType}</td>
              <td className="p-3 text-right font-bold">{formatMoney(d.totalAmount)}</td>
            </tr>
          ))}
        </tbody>
      </Section>
      {rows.length > 0 && <TablePagination {...pag} />}
    </div>
  );
}

function AddedProducts({ rows }: { rows: Added[] }) {
  const pag = useTablePagination(rows);
  return (
    <div>
      <Section title={tr("Qo'shgan mahsulotlarim ({0})", rows.length)} link={{ href: "/retail/products", label: tr("Mahsulotlar") }} empty={rows.length ? null : tr("Bu davrda mahsulot qo'shmagansiz")}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Vaqti")}</th><th className="p-3 font-medium">{tr("Mahsulot")}</th><th className="p-3 font-medium">{tr("Turi")}</th><th className="p-3 text-right font-medium">{tr("Miqdori")}</th></tr></thead>
        <tbody>
          {pag.paginated.map((a, i) => (
            <tr key={`${a.at}-${a.productId}-${i}`} className="border-b last:border-0">
              <td className="p-3">{when(a.at)}</td>
              <td className="max-w-64 truncate p-3 font-medium">{a.name}</td>
              <td className="p-3">{a.isNew ? tr("Yangi mahsulot") : tr("Kirim")}</td>
              <td className="p-3 text-right font-bold">{formatNumber(a.quantity)} {trv(a.unit)}</td>
            </tr>
          ))}
        </tbody>
      </Section>
      {rows.length > 0 && <TablePagination {...pag} />}
    </div>
  );
}

export default function MyReport() {
  const { user } = useAuth();
  const courier = (user?.role as string) === "warehouse_delivery";
  const today = isoDay(new Date());
  const [day, setDay] = useState(today);
  const [period, setPeriod] = useState<Period>("month");
  const { data, error } = useMyWork(...range(day, period));
  const created = data?.added.filter(a => a.isNew).length ?? 0;
  const sums = deliverySums(data?.deliveries ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><BarChart3 className="h-6 w-6" />{" "}{tr("Hisobotlarim")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {([["day", tr("Kunlik")], ["month", tr("Oylik")]] as const).map(([key, label]) => (
            <Button key={key} size="sm" aria-pressed={period === key} variant={period === key ? "default" : "outline"} onClick={() => setPeriod(key)}>{label}</Button>
          ))}
          {period === "day"
            ? <Input type="date" aria-label={tr("Kun")} className="h-9 w-40" value={day} max={today} onChange={e => e.target.value && setDay(e.target.value)} />
            : <Input type="month" aria-label={tr("Oy")} className="h-9 w-44" value={day.slice(0, 7)} max={today.slice(0, 7)} onChange={e => /^\d{4}-\d{2}$/.test(e.target.value) && setDay(`${e.target.value}-01`)} />}
        </div>
      </div>
      {!data ? <PanelState error={error} /> : (
        <>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {courier && <>
              <Stat label={tr("Topshirgan buyurtmalarim")} note={formatMoney(sums.total)}>{tr("{0} ta", data.deliveries.length)}</Stat>
              <Stat label={tr("Naqd olgan pulim")}><Money value={sums.cash} /></Stat>
              <Stat label={tr("Karta va o'tkazma")}><Money value={sums.bank} /></Stat>
            </>}
            <Stat label={tr("Qo'shgan mahsulotlarim")} note={tr("Yangi: {0} ta, kirim: {1} ta", created, data.added.length - created)}>{tr("{0} ta", data.added.length)}</Stat>
          </div>
          {courier && <Deliveries rows={data.deliveries} />}
          <AddedProducts rows={data.added} />
        </>
      )}
    </div>
  );
}

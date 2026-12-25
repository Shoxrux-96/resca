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
      <Section title={`Topshirgan buyurtmalarim (${rows.length})`} link={{ href: "/retail/customer-orders", label: "Buyurtmalar" }} empty={rows.length ? null : "Bu davrda topshirilgan buyurtma yo'q"}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">ID</th><th className="p-3 font-medium">Topshirilgan</th><th className="p-3 font-medium">Mijoz</th><th className="p-3 font-medium">Manzil</th><th className="p-3 font-medium">To'lov</th><th className="p-3 text-right font-medium">Summasi</th></tr></thead>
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
      <Section title={`Qo'shgan mahsulotlarim (${rows.length})`} link={{ href: "/retail/products", label: "Mahsulotlar" }} empty={rows.length ? null : "Bu davrda mahsulot qo'shmagansiz"}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">Vaqti</th><th className="p-3 font-medium">Mahsulot</th><th className="p-3 font-medium">Turi</th><th className="p-3 text-right font-medium">Miqdori</th></tr></thead>
        <tbody>
          {pag.paginated.map((a, i) => (
            <tr key={`${a.at}-${a.productId}-${i}`} className="border-b last:border-0">
              <td className="p-3">{when(a.at)}</td>
              <td className="max-w-64 truncate p-3 font-medium">{a.name}</td>
              <td className="p-3">{a.isNew ? "Yangi mahsulot" : "Kirim"}</td>
              <td className="p-3 text-right font-bold">{formatNumber(a.quantity)} {a.unit}</td>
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
        <h1 className="flex items-center gap-2 text-2xl font-bold"><BarChart3 className="h-6 w-6" /> Hisobotlarim</h1>
        <div className="flex flex-wrap items-center gap-2">
          {([["day", "Kunlik"], ["month", "Oylik"]] as const).map(([key, label]) => (
            <Button key={key} size="sm" aria-pressed={period === key} variant={period === key ? "default" : "outline"} onClick={() => setPeriod(key)}>{label}</Button>
          ))}
          {period === "day"
            ? <Input type="date" aria-label="Kun" className="h-9 w-40" value={day} max={today} onChange={e => e.target.value && setDay(e.target.value)} />
            : <Input type="month" aria-label="Oy" className="h-9 w-44" value={day.slice(0, 7)} max={today.slice(0, 7)} onChange={e => /^\d{4}-\d{2}$/.test(e.target.value) && setDay(`${e.target.value}-01`)} />}
        </div>
      </div>
      {!data ? <PanelState error={error} /> : (
        <>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {courier && <>
              <Stat label="Topshirgan buyurtmalarim" note={formatMoney(sums.total)}>{data.deliveries.length} ta</Stat>
              <Stat label="Naqd olgan pulim"><Money value={sums.cash} /></Stat>
              <Stat label="Karta va o'tkazma"><Money value={sums.bank} /></Stat>
            </>}
            <Stat label="Qo'shgan mahsulotlarim" note={`Yangi: ${created} ta, kirim: ${data.added.length - created} ta`}>{data.added.length} ta</Stat>
          </div>
          {courier && <Deliveries rows={data.deliveries} />}
          <AddedProducts rows={data.added} />
        </>
      )}
    </div>
  );
}

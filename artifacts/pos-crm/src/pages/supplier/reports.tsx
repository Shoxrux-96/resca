import { useEffect, useState } from "react";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { formatNumber } from "@/lib/money";
import { BarChart3, Printer } from "lucide-react";
import { MONTHS } from "../retail/chart-kit";
import { printTables } from "../retail/report-print";
import { acceptRate, average, selectClass, useReport, type Stats } from "./report-data";

const STAT_HEAD = ["Yuborilgan", "Qabul qilingan", "Kutilmoqda", "Rad etilgan"];
const cell = (count: number, sum: string) => (count ? `${formatNumber(sum)} (${count} ta)` : "—");
const statCells = (s: Stats) => [cell(s.sentCount, s.sent), cell(s.acceptedCount, s.accepted), cell(s.pendingCount, s.pending), cell(s.rejectedCount, s.rejected)];

function Table({ title, head, rows, empty }: { title: string; head: string[]; rows: string[][]; empty: string }) {
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent className="p-0">
        {!rows.length ? <div className="p-6 text-center text-sm text-muted-foreground">{empty}</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-y bg-muted/50">{head.map((h, i) => <th key={h} className={`whitespace-nowrap p-3 font-medium ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody>{rows.map((r, k) => (
                <tr key={k} className="border-b last:border-0">{r.map((v, i) => <td key={i} className={`p-3 ${i ? "whitespace-nowrap text-right" : "min-w-32"}`}>{v}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function SupplierReports() {
  const { user } = useAuth();
  const [now] = useState(() => new Date());
  const [yearly, setYearly] = useState(false);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [venueId, setVenueId] = useState<number>();
  // Do'konlar ro'yxati va birinchi yil tanlangan do'konga bog'liq bo'lmasin
  const all = useReport(now.getFullYear()).report;
  const { report, error } = useReport(year, yearly ? undefined : month, venueId);
  const shops = all?.byShop ?? [];
  // Do'kon kirishni to'xtatib qo'ysa, filtr unda qolib ketmasin
  useEffect(() => { if (all && venueId && !all.byShop.some(s => s.venueId === venueId)) setVenueId(undefined); }, [all, venueId]);

  if (error) return <Card  ><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>;
  if (!report) return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" /></div>;

  // Sarlavha yuklangan hisobotning o'z davridan olinadi
  const [y, m, d] = report.points[0].date.split("-").map(Number);
  const daily = d !== undefined;
  const period = daily ? `${MONTHS[m - 1]} ${y}` : `${y}-yil`;
  const t = report.totals;
  const rate = acceptRate(t);
  const points = report.points.filter(p => p.sentCount).map(p => [daily ? p.date.split("-").reverse().join(".") : MONTHS[Number(p.date.slice(5)) - 1], ...statCells(p)]);
  const byShop = [...report.byShop].filter(s => s.sentCount).sort((a, b) => a.name.localeCompare(b.name)).sort((a, b) => Number(b.accepted) - Number(a.accepted)).map(s => [s.name, ...statCells(s)]);
  const goods = report.products.map(p => [p.name, `${formatNumber(p.quantity)} ${p.unit ?? ""}`.trim(), formatNumber(p.total)]);
  const tables: [string, string[], string[][]][] = [
    [daily ? "Kunlar bo'yicha, so'm" : "Oylar bo'yicha, so'm", [daily ? "Sana" : "Oy", ...STAT_HEAD], points],
    ["Korxonalar bo'yicha, so'm", ["Korxona", ...STAT_HEAD], byShop],
    ["Qabul qilingan mahsulotlar", ["Mahsulot", "Miqdori", "Summasi, so'm"], goods],
  ];
  const cards = [
    { title: "Qabul qilingan", value: t.accepted, note: `${t.acceptedCount} ta yuk xati` },
    { title: "Kutilmoqda", value: t.pending, note: `${t.pendingCount} ta yuk xati` },
    { title: "Rad etilgan", value: t.rejected, note: `${t.rejectedCount} ta yuk xati` },
    { title: "O'rtacha yuk xati", value: average(t), note: rate === null ? "Qabul qilish foizi: hali javob yo'q" : `Qabul qilish foizi: ${formatNumber(rate)}%` },
  ];
  const years = Array.from({ length: now.getFullYear() - (all?.firstYear ?? now.getFullYear()) + 1 }, (_, i) => now.getFullYear() - i);
  const print = () => {
    const who = [user?.name, venueId && shops.find(s => s.venueId === venueId)?.name].filter(Boolean).join(" → ");
    printTables(`${who} — yuk xatlari hisoboti, ${period}`, [
      ["Jami", ["Ko'rsatkich", "Summa, so'm", "Izoh"], [["Yuborilgan", formatNumber(t.sent), `${t.sentCount} ta yuk xati`], ...cards.map(c => [c.title, formatNumber(c.value), c.note])]],
      ...tables,
    ]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><BarChart3 className="h-6 w-6" /> Hisobotlarim</h1>
          <p className="text-sm text-muted-foreground">{period}, yuk xatidagi sana bo'yicha</p>
        </div>
        <Button variant="outline" onClick={print} disabled={!t.sentCount}><Printer className="mr-2 h-4 w-4" /> Chop etish / PDF</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {([[false, "Oylik"], [true, "Yillik"]] as const).map(([v, name]) => (
          <Button key={name} size="sm" aria-pressed={yearly === v} variant={yearly === v ? "default" : "outline"} onClick={() => setYearly(v)}>{name}</Button>
        ))}
        {!yearly && <select aria-label="Oy" className={selectClass} value={month} onChange={e => setMonth(Number(e.target.value))}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>}
        <select aria-label="Yil" className={selectClass} value={year} onChange={e => setYear(Number(e.target.value))}>{years.map(v => <option key={v} value={v}>{v}</option>)}</select>
        <select aria-label="Korxona" className={`${selectClass} max-w-full`} value={venueId ?? ""} onChange={e => setVenueId(Number(e.target.value) || undefined)}>
          <option value="">Barcha korxonalar</option>
          {shops.map(s => <option key={s.venueId} value={s.venueId}>{s.name}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(c => (
          <Card key={c.title}><CardContent className="p-4">
            <div className="text-sm text-muted-foreground">{c.title}</div>
            <div className="mt-2"><Money value={c.value} size={1.5} /></div>
            <div className="mt-1 text-xs text-muted-foreground">{c.note}</div>
          </CardContent></Card>
        ))}
      </div>
      {tables.map(([title, head, rows], i) => <Table key={i} title={title} head={head} rows={rows} empty={i === 2 ? "Bu davrda qabul qilingan mahsulot yo'q" : "Bu davrda yuk xati yo'q"} />)}
      {t.withdrawnCount > 0 && <p className="text-xs text-muted-foreground">O'zingiz qaytarib olgan {t.withdrawnCount} ta yuk xati hisobga kirmagan.</p>}
    </div>
  );
}

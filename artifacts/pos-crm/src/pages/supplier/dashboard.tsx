import { useMemo, useState } from "react";
import type { ChartConfiguration } from "chart.js";
import { Money } from "@/components/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTheme } from "@/hooks/use-theme";
import { CheckCircle2, Clock, LayoutDashboard, Store, Truck } from "lucide-react";
import { ChartCanvas, MONTHS, MONTHS_SHORT, PALETTE, compact, fmt } from "../retail/chart-kit";
import { acceptRate, average, selectClass, useReport, type Report } from "./report-data";

type Theme = "light" | "dark";
type Series = { name: string; values: (number | null)[]; color: string };
type Spec = {
  type: "line" | "bar"; labels: string[]; titles?: string[]; series: Series[];
  value?: (n: number) => string; tick?: (n: number) => string; max?: number; stacked?: boolean; horizontal?: boolean;
};

function chart(theme: Theme, { type, labels, titles = labels, series, value = String, tick = value, max, stacked, horizontal }: Spec): ChartConfiguration {
  const c = PALETTE[theme];
  const scale = {
    stacked, beginAtZero: true, max, border: { display: false }, grid: { color: c.grid },
    ticks: { color: c.text, maxTicksLimit: horizontal ? 4 : 6, maxRotation: 0, callback: (v: number | string) => (Number.isInteger(Number(v)) || tick !== String ? tick(Number(v)) : "") },
  };
  const names = { stacked, grid: { display: false }, border: { color: c.grid }, ticks: { color: c.text, maxRotation: 0, autoSkipPadding: 8 } };
  return {
    type,
    data: {
      labels,
      datasets: series.map(s => type === "line" ? {
        label: s.name, data: s.values, borderColor: s.color, backgroundColor: s.color, borderWidth: 2, clip: 8,
        cubicInterpolationMode: "monotone" as const, pointRadius: 4, pointHoverRadius: 6, pointBorderColor: c.surface, pointBorderWidth: 2,
      } : {
        label: s.name, data: s.values, backgroundColor: s.color, maxBarThickness: 24, borderRadius: 4,
        ...(stacked && { borderColor: c.surface, borderWidth: 1 }),
      }),
    },
    options: {
      indexAxis: horizontal ? "y" : "x", responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false, axis: horizontal ? "y" : "x" },
      scales: horizontal ? { x: scale, y: names } : { x: names, y: scale },
      plugins: {
        legend: { display: series.length > 1, align: "start", labels: { color: c.text, usePointStyle: true, pointStyle: "circle", boxHeight: 7 } },
        tooltip: { callbacks: { title: items => titles[items[0].dataIndex], label: item => `${item.dataset.label}: ${value(Number(item.raw))}` } },
      },
    },
  } as ChartConfiguration;
}

const short = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);

function buildCharts(theme: Theme, r: Report, year: number) {
  const c = PALETTE[theme];
  const [blue, orange, green, amber, pink] = c.series;
  const now = new Date();
  // Hali kelmagan oylar chiziqda nolga tushib ketmaydi
  const lastMonth = year < now.getFullYear() ? 11 : Math.max(now.getMonth(), r.points.reduce((m, p, i) => (p.sentCount ? i : m), 0));
  const line = (get: (p: Report["points"][number]) => number | null) => r.points.map((p, i) => (i <= lastMonth ? get(p) : null));
  const months = { labels: MONTHS_SHORT, titles: MONTHS.map(m => `${m} ${year}`) };
  const money = { value: fmt, tick: compact };
  const shops = r.byShop.filter(s => Number(s.accepted) > 0).slice(0, 8);
  const goods = r.products.slice(0, 8);
  const top = (names: string[], totals: string[], color: string): Spec => ({
    type: "bar", horizontal: true, labels: names.map(short), titles: names, ...money, series: [{ name: "Qabul qilingan", values: totals.map(Number), color }],
  });
  const list: { title: string; note: string; wide?: boolean; spec: Spec; empty?: boolean }[] = [
    { title: "Yuk xatlari summasi", note: "Yuborilgan va do'kon qabul qilgan, oylar bo'yicha", wide: true, spec: { type: "line", ...months, ...money, series: [
      { name: "Yuborilgan", values: line(p => Number(p.sent)), color: orange }, { name: "Qabul qilingan", values: line(p => Number(p.accepted)), color: green },
    ] } },
    { title: "Yuk xatlari soni", note: "Holati bo'yicha, har oy", spec: { type: "bar", stacked: true, ...months, value: n => `${n} ta`, tick: String, series: [
      { name: "Qabul qilingan", values: r.points.map(p => p.acceptedCount), color: green },
      { name: "Kutilmoqda", values: r.points.map(p => p.pendingCount), color: amber },
      { name: "Rad etilgan", values: r.points.map(p => p.rejectedCount), color: pink },
    ] } },
    { title: "O'rtacha yuk xati", note: "Bitta qabul qilingan yuk xatining o'rtacha summasi", spec: { type: "line", ...months, ...money,
      series: [{ name: "O'rtacha", values: line(p => (p.acceptedCount ? Number(average(p)) : null)), color: blue }] } },
    { title: "Faol korxonalar", note: "Shu oyda yuk xati yuborilgan korxonalar soni", spec: { type: "bar", ...months, value: n => `${n} ta`, tick: String,
      series: [{ name: "Korxonalar", values: r.points.map(p => p.shops), color: blue }] } },
    { title: "Qabul qilish foizi", note: "Do'kon javob bergan yuk xatlaridan qanchasi qabul qilingan", spec: { type: "line", ...months, value: n => `${n}%`, max: 100,
      series: [{ name: "Qabul qilingan", values: line(acceptRate), color: green }] } },
    { title: "Korxonalar bo'yicha", note: `${year}-yil, qabul qilingan summa`, empty: !shops.length, spec: top(shops.map(s => s.name), shops.map(s => s.accepted), blue) },
    { title: "Eng ko'p yetkazilgan mahsulotlar", note: `${year}-yil, qabul qilingan summa`, empty: !goods.length,
      spec: top(goods.map(g => (g.unit ? `${g.name} (${g.unit})` : g.name)), goods.map(g => g.total), blue) },
  ];
  return list.map(x => ({ ...x, config: chart(theme, x.spec) }));
}

export default function SupplierDashboard() {
  const { theme } = useTheme();
  const [today] = useState(() => new Date());
  const [year, setYear] = useState(today.getFullYear());
  const { report, error } = useReport(year);
  const charts = useMemo(() => {
    // Yil almashganda eski hisobot yangi yil nomi bilan chizilmaydi
    return report?.points[0].date.startsWith(String(year)) ? buildCharts(theme, report, year) : null;
  }, [report, theme, year]);

  if (error) return <Card  ><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>;
  if (!report || !charts) return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" /></div>;

  const t = report.totals;
  const month = year === today.getFullYear() ? report.points[today.getMonth()] : null;
  const cards = [
    { title: "Qabul qilingan summa", icon: CheckCircle2, value: <Money value={t.accepted} size={1.5} />, month: month && fmt(month.accepted) },
    { title: "Kutilayotgan summa", icon: Clock, value: <Money value={t.pending} size={1.5} />, month: month && fmt(month.pending) },
    { title: "Yuborilgan yuk xatlari", icon: Truck, value: <Money value={t.sentCount} size={1.5} unit=" ta" />, month: month && `${month.sentCount} ta` },
    { title: "Yuk yuborilgan korxonalar", icon: Store, value: <Money value={t.shops} size={1.5} unit={` / ${report.byShop.length} ta`} />, month: month && `${month.shops} ta` },
  ];
  const years = Array.from({ length: today.getFullYear() - report.firstYear + 1 }, (_, i) => today.getFullYear() - i);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><LayoutDashboard className="h-6 w-6" /> Dashboard</h1>
        <select aria-label="Yil" className={selectClass} value={year} onChange={e => setYear(Number(e.target.value))}>
          {years.map(y => <option key={y} value={y}>{y}-yil</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(c => (
          <Card key={c.title}><CardContent className="p-4">
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">{c.title}<c.icon className="h-4 w-4 shrink-0" /></div>
            <div className="mt-2">{c.value}</div>
            {c.month && <div className="mt-1 text-xs text-muted-foreground">Shu oy: {c.month}</div>}
          </CardContent></Card>
        ))}
      </div>
      {!t.sentCount ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">{year}-yilda yuk xati yuborilmagan. Grafiklar birinchi yuk xatidan keyin chiqadi.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {charts.map(x => (
            <Card key={x.title} className={`min-w-0 ${x.wide ? "lg:col-span-2" : ""}`}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{x.title}</CardTitle>
                <p className="text-sm text-muted-foreground">{x.note}</p>
              </CardHeader>
              <CardContent>
                {x.empty ? <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">Hali qabul qilingan yuk xati yo'q</div>
                  : <ChartCanvas config={x.config} className={x.wide ? "h-72" : "h-64"} label={`${x.title}, ${year}-yil`} />}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

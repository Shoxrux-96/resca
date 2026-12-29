import { Money } from "@/components/money";
import { useLive } from "@/lib/live";
import { useState, useEffect, useMemo } from "react";
import type { ChartConfiguration } from "chart.js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { apiFetch } from "@/lib/api";
import { AlertTriangle } from "lucide-react";
import { ChartCanvas, MONTHS, MONTHS_SHORT, PALETTE, compact, fmt } from "./chart-kit";
import { tr } from "@/lib/i18n";

type Totals = { revenue: number; cost: number; expenses: number; profit: number; salesCount: number; exact: Record<"revenue" | "cost" | "expenses" | "profit", string> };
type Point = Totals & { date: string };
type Series = { totals: Totals; points: Point[] };
type Report = { today: Totals; daily: Series; monthly: Series; yearly: Series; missingCost: string[] };
type Period = "daily" | "monthly" | "yearly";

const PERIODS: [Period, string][] = [["daily", tr("Kunlik")], ["monthly", tr("Oylik")], ["yearly", tr("Yillik")]];

/** Davr uchun barcha yorliqlar; hali kelmagan kun/oylar bo'sh qoladi. */
function axis(period: Period, points: Point[], year: number, month: number) {
  if (period === "yearly") return { labels: points.map(p => p.date.slice(0, 4)), rows: points as (Point | undefined)[] };
  const length = period === "daily" ? new Date(year, month, 0).getDate() : 12;
  return {
    labels: Array.from({ length }, (_, i) => (period === "daily" ? String(i + 1) : MONTHS_SHORT[i])),
    rows: Array.from({ length }, (_, i) => points[i] as Point | undefined),
  };
}

function lineConfig(
  theme: "light" | "dark", labels: string[], rows: (Point | undefined)[], title: (i: number) => string, small: boolean,
): ChartConfiguration {
  const c = PALETTE[theme];
  const lonely = rows.filter(Boolean).length === 1;
  const line = (name: string, key: "revenue" | "profit", color: string) => ({
    label: name,
    data: rows.map(r => (r ? r[key] : null)),
    borderColor: color,
    backgroundColor: `${color}1a`,
    fill: key === "revenue" ? "origin" : false,
    borderWidth: 2,
    // Silliq to'lqin, lekin haqiqiy qiymatdan oshib ketmaydi
    cubicInterpolationMode: "monotone" as const,
    pointRadius: lonely ? 4 : 0,
    pointHoverRadius: 5,
    pointBackgroundColor: color,
    pointBorderColor: c.surface,
    pointBorderWidth: 2,
  });
  return {
    type: "line",
    data: { labels, datasets: [line(tr("Daromad"), "revenue", c.revenue), line(tr("Sof foyda"), "profit", c.profit)] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      layout: { padding: small ? 4 : 0 },
      scales: {
        x: { display: !small, grid: { display: false }, border: { color: c.grid }, ticks: { color: c.text, maxRotation: 0, autoSkipPadding: 12 } },
        y: {
          display: !small, beginAtZero: true, border: { display: false },
          grid: { color: c.grid }, ticks: { color: c.text, maxTicksLimit: 7, callback: v => compact(Number(v)) },
        },
      },
      plugins: {
        legend: { display: !small, align: "start", labels: { color: c.text, usePointStyle: true, pointStyle: "circle", boxHeight: 7 } },
        tooltip: {
          callbacks: {
            title: items => title(items[0].dataIndex),
            label: item => `${item.dataset.label}: ${fmt(Number(item.raw))}`,
          },
        },
      },
    },
  };
}

function barConfig(theme: "light" | "dark", t: Totals): ChartConfiguration {
  const c = PALETTE[theme];
  return {
    type: "bar",
    data: {
      labels: [tr("Daromad"), tr("Tannarx"), tr("Xarajatlar"), tr("Sof foyda")],
      datasets: [{
        data: [t.revenue, t.cost, t.expenses, t.profit],
        backgroundColor: [c.revenue, c.neutral, c.neutral, c.profit],
        maxBarThickness: 24,
        borderRadius: 4,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { beginAtZero: true, border: { display: false }, grid: { color: c.grid }, ticks: { color: c.text, maxTicksLimit: 4, maxRotation: 0, callback: v => compact(Number(v)) } },
        y: { grid: { display: false }, border: { color: c.grid }, ticks: { color: c.text } },
      },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: item => fmt(Number(item.raw)) } } },
    },
  };
}

function pointTitle(period: Period, i: number, points: (Point | undefined)[], year: number, month: number) {
  if (period === "daily") return `${i + 1}-${MONTHS[month - 1].toLowerCase()} ${year}`;
  if (period === "monthly") return `${MONTHS[i]} ${year}`;
  return tr("{0}-yil", points[i]?.date.slice(0, 4));
}

function SummaryCard({ title, totals, period, series, year, month }: {
  title: string; totals: Totals; period: Period; series: Series; year: number; month: number;
}) {
  const { theme } = useTheme();
  const config = useMemo(() => {
    const { labels, rows } = axis(period, series.points, year, month);
    return lineConfig(theme, labels, rows, i => pointTitle(period, i, rows, year, month), true);
  }, [theme, period, series, year, month]);
  const c = PALETTE[theme];
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex justify-between text-sm text-muted-foreground">
          <span className="font-medium">{title}</span><span>{tr("{0} ta sotuv", totals.salesCount)}</span>
        </div>
        <div className="mt-2 space-y-1">
          {([[tr("Daromad"), totals.exact.revenue, c.revenue], [tr("Sof foyda"), totals.exact.profit, c.profit]] as const).map(([name, value, color]) => (
            <div key={name}>
              <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded" style={{ background: color }} /> {name}
              </div>
              <Money value={value} size={1.125} />
            </div>
          ))}
        </div>
        <ChartCanvas config={config} className="h-20 mt-3" label={tr("{0}: daromad va sof foyda grafigi", title)} />
      </CardContent>
    </Card>
  );
}

export default function ProfitCharts({ venueId }: { venueId: number }) {
  const { theme } = useTheme();
  const now = new Date();
  const [today] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [period, setPeriod] = useState<Period>("daily");
  const [selected, setSelected] = useState(today);
  const [current, setCurrent] = useState<Report | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  const live = useLive();
  useEffect(() => {
    let active = true;
    const isCurrent = selected.year === today.year && selected.month === today.month;
    setError("");
    apiFetch<Report>(`/api/venues/${venueId}/retail/profit-report?year=${selected.year}&month=${selected.month}`)
      .then(r => {
        if (!active) return;
        setReport(r);
        if (isCurrent) setCurrent(r);
      })
      .catch(err => { if (active) setError(err.message || tr("Hisobotni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [venueId, selected, today, live]);

  const { year, month } = selected;
  const series = report?.[period];
  const charts = useMemo(() => {
    if (!series) return null;
    const { labels, rows } = axis(period, series.points, year, month);
    const title = (i: number) => pointTitle(period, i, rows, year, month);
    return { rows, title, line: lineConfig(theme, labels, rows, title, false), bar: barConfig(theme, series.totals) };
    // year/month report bilan birga yangilanadi
  }, [series, period, theme]);

  if (error) return <Card><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>;
  if (!report || !current || !charts || !series) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;
  }

  const periodName = period === "daily" ? tr("{0} {1}, kunlar bo'yicha", MONTHS[month - 1], year)
    : period === "monthly" ? tr("{0}-yil, oylar bo'yicha", year) : tr("So'nggi 5 yil");
  const selectClass = "h-9 rounded-md border border-input bg-input text-foreground px-2 text-sm";
  const years = Array.from({ length: 5 }, (_, i) => today.year - i);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <SummaryCard title={tr("Bugun")} totals={current.today} period="daily" series={current.daily} {...today} />
        <SummaryCard title={tr("Shu oy")} totals={current.daily.totals} period="monthly" series={current.monthly} {...today} />
        <SummaryCard title={tr("Shu yil")} totals={current.monthly.totals} period="yearly" series={current.yearly} {...today} />
      </div>

      {report.missingCost.length > 0 && (
        <div className="flex gap-2 rounded-lg border border-amber-500/50 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-500" />
          <span>{tr("Tannarxi kiritilmagan, shuning uchun sof foyda haqiqiydan ko'p chiqadi: {0}", report.missingCost.join(", "))}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([key, name]) => (
          <Button key={key} size="sm" aria-pressed={period === key} variant={period === key ? "default" : "outline"} onClick={() => setPeriod(key)}>{name}</Button>
        ))}
        {period === "daily" && (
          <select aria-label={tr("Oy")} value={month} onChange={e => setSelected({ year, month: Number(e.target.value) })} className={selectClass}>
            {MONTHS.map((name, i) => <option key={name} value={i + 1} disabled={year === today.year && i + 1 > today.month}>{name}</option>)}
          </select>
        )}
        {period !== "yearly" && (
          <select
            aria-label={tr("Yil")} value={year} className={selectClass}
            onChange={e => {
              const y = Number(e.target.value);
              setSelected({ year: y, month: y === today.year ? Math.min(month, today.month) : month });
            }}
          >
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{tr("Daromad va sof foyda")}</CardTitle>
            <p className="text-sm text-muted-foreground">{periodName}</p>
          </CardHeader>
          <CardContent>
            <ChartCanvas config={charts.line} className="h-72" label={tr("Daromad va sof foyda, {0}", periodName)} />
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{tr("Sof foyda qanday chiqdi")}</CardTitle>
            <p className="text-sm text-muted-foreground">{periodName}</p>
          </CardHeader>
          <CardContent>
            <ChartCanvas config={charts.bar} className="h-44" label={tr("Daromad, tannarx, xarajatlar va sof foyda, {0}", periodName)} />
            <div className="mt-3 space-y-1 text-sm">
              {([[tr("Daromad"), series.totals.exact.revenue], [tr("− Tannarx"), series.totals.exact.cost], [tr("− Xarajatlar"), series.totals.exact.expenses]] as const).map(([name, value]) => (
                <div key={name} className="flex justify-between gap-2"><span className="shrink-0 text-muted-foreground">{name}</span><span className="text-right">{fmt(value)}</span></div>
              ))}
              <div className="flex justify-between gap-2 border-t pt-1 font-bold"><span className="shrink-0">{tr("Sof foyda")}</span><span className="text-right">{fmt(series.totals.exact.profit)}</span></div>
            </div>
          </CardContent>
        </Card>
      </div>

      <details className="rounded-lg border">
        <summary className="cursor-pointer p-3 text-sm font-medium">{tr("Raqamlar jadvali")}</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y bg-muted/50">
                <th className="text-left p-3 font-medium">{tr("Davr")}</th>
                {[tr("Sotuvlar"), tr("Daromad"), tr("Tannarx"), tr("Xarajatlar"), tr("Sof foyda")].map(h => <th key={h} className="text-right p-3 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {charts.rows.map((p, i) => p && (p.salesCount > 0 || p.expenses > 0) && (
                <tr key={p.date} className="border-b whitespace-nowrap">
                  <td className="p-3">{charts.title(i)}</td>
                  <td className="p-3 text-right">{p.salesCount}</td>
                  <td className="p-3 text-right">{fmt(p.exact.revenue)}</td>
                  <td className="p-3 text-right">{fmt(p.exact.cost)}</td>
                  <td className="p-3 text-right">{fmt(p.exact.expenses)}</td>
                  <td className="p-3 text-right font-medium">{fmt(p.exact.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

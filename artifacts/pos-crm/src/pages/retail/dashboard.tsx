import { LOW_STOCK_LIMIT } from "@/lib/stock";
import { Money } from "@/components/money";
import { useLive } from "@/lib/live";
import { useState, useEffect, useMemo, type ReactNode } from "react";
import type { ChartConfiguration } from "chart.js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import {
  LayoutDashboard, Package, ShoppingCart, TrendingUp, TrendingDown,
  AlertTriangle, Users, Receipt, HandCoins, Wallet, Calculator,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ChartCanvas, MONTHS, MONTHS_SHORT, PALETTE, compact, fmt } from "./chart-kit";
import { tr, trv } from "@/lib/i18n";

type Metric = { total: number | null; today: number | null; totalExact: string | null; todayExact: string | null; values: (number | null)[] };
type TopItem = {
  id: number | null; name: string; total: number; totalExact: string | null; quantity: number | null; unit: string | null;
  count: number | null; remaining: number | null; values: number[];
};
type MetricKey = "revenue" | "sales" | "averageCheck" | "debtGiven" | "debtCollected" | "profit" | "expenses";
type DashboardData = {
  buckets: string[];
  metrics: Partial<Record<MetricKey, Metric>>;
  remainingDebt: number;
  debtorsCount: number;
  topProducts: TopItem[];
  topCashiers: TopItem[];
  topDebtors: TopItem[];
  topProfit: TopItem[] | null;
};
type InventoryAlert = { id: number; name: string; unit: string; quantity: number; minQuantity: number };
type Period = "day" | "month";
type View = { period: Period; year: number; month: number };

const fmtQty = (n: number) => String(Number(n.toFixed(7)));
const fmtCount = (n: number) => tr("{0} ta", n);

function axisLabels({ period, year, month }: View) {
  return period === "day"
    ? Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => String(i + 1))
    : MONTHS_SHORT;
}
const pointTitle = ({ period, year, month }: View, i: number) =>
  period === "day" ? `${i + 1}-${MONTHS[month - 1].toLowerCase()} ${year}` : `${MONTHS[i]} ${year}`;

function lineChart(
  theme: "light" | "dark", view: View,
  lines: { name: string; values: (number | null)[]; color: string }[],
  format: (n: number) => string, small: boolean,
): ChartConfiguration {
  const c = PALETTE[theme];
  return {
    type: "line",
    data: {
      labels: axisLabels(view),
      datasets: lines.map(l => ({
        label: l.name,
        data: l.values,
        borderColor: l.color,
        backgroundColor: `${l.color}1a`,
        fill: lines.length === 1 ? "origin" : false,
        borderWidth: 2,
        cubicInterpolationMode: "monotone" as const,
        // Ikki yonida qiymat bo'lmagan nuqta chiziqsiz ko'rinmay qolmasin
        pointRadius: l.values.map((v, i) => (v !== null && l.values[i - 1] == null && l.values[i + 1] == null ? 4 : 0)),
        pointHoverRadius: 5,
        pointBackgroundColor: l.color,
        pointBorderColor: c.surface,
        pointBorderWidth: 2,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      layout: { padding: small ? 4 : 0 },
      scales: {
        x: { display: !small, grid: { display: false }, border: { color: c.grid }, ticks: { color: c.text, maxRotation: 0, autoSkipPadding: 12 } },
        y: {
          display: !small, beginAtZero: true, border: { display: false },
          grid: { color: c.grid }, ticks: { color: c.text, maxTicksLimit: 6, callback: v => compact(Number(v)) },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => pointTitle(view, items[0].dataIndex),
            label: item => `${item.dataset.label}: ${format(Number(item.raw))}`,
          },
        },
      },
    },
  };
}

function MetricCard({ title, icon, metric, view, format = fmt, color, note }: {
  title: string; icon: ReactNode; metric: Metric; view: View; format?: (n: number) => string; color?: string; note?: string;
}) {
  const { theme } = useTheme();
  const lineColor = color ?? PALETTE[theme].revenue;
  const config = useMemo(
    () => lineChart(theme, view, [{ name: title, values: metric.values, color: lineColor }], format, true),
    [theme, view, title, metric, lineColor, format],
  );
  const show = (n: number | null) => (n === null ? "—" : format(n));
  return (
    <Card className="min-w-0">
      <CardContent className="p-4">
        <div className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">{icon} {title}</div>
        {format === fmt && metric.total !== null
          ? <div className="mt-1"><Money value={metric.totalExact ?? metric.total} /></div>
          : <div className="text-xl font-bold mt-1">{show(metric.total)}</div>}
        <div className="text-xs text-muted-foreground">{tr("Bugun: {0}", format === fmt && metric.today !== null ? fmt(metric.todayExact ?? metric.today) : show(metric.today))}</div>
        {note && <div className="text-xs text-red-500 font-medium">{note}</div>}
        <ChartCanvas config={config} className="h-16 mt-2" label={tr("{0} grafigi", title)} />
      </CardContent>
    </Card>
  );
}

function TopCard({ title, subtitle, icon, items, view, empty, main, detail }: {
  title: string; subtitle: string; icon: ReactNode; items: TopItem[]; view: View; empty: string;
  main: (i: TopItem) => string; detail: (i: TopItem) => string;
}) {
  const { theme } = useTheme();
  const colors = PALETTE[theme].series;
  const config = useMemo(
    () => lineChart(theme, view, items.map((it, i) => ({ name: it.name, values: it.values, color: colors[i] })), fmt, false),
    [theme, view, items, colors],
  );
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">{icon} {title}</CardTitle>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">{empty}</div>
        ) : (
          <>
            <ChartCanvas config={config} className="h-52" label={`${title}: ${items.map(i => `${i.name} ${main(i)}`).join(", ")}`} />
            <ol className="mt-3 divide-y">
              {items.map((it, i) => (
                <li key={it.id ?? "unknown"} className="flex items-center gap-2 py-2 text-sm">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: colors[i] }} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium break-words">{i + 1}. {it.name}</span>
                    <span className="block text-xs text-muted-foreground">{detail(it)}</span>
                  </span>
                  <span className="max-w-[60%] text-right font-bold">{main(it)}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function RetailDashboard() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const venueId = user?.venueId;
  const [today] = useState(() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1 }; });
  const [selected, setSelected] = useState<View>({ period: "day", ...today });
  // Ma'lumot va u tegishli davr birga saqlanadi: yuklanayotganda grafik noto'g'ri sanani ko'rsatmaydi
  const [loaded, setLoaded] = useState<{ data: DashboardData; view: View } | null>(null);
  const [alerts, setAlerts] = useState<InventoryAlert[]>([]);
  const [error, setError] = useState("");

  const live = useLive();
  useEffect(() => {
    apiFetch<InventoryAlert[]>("/api/retail/inventory/alerts").then(setAlerts).catch(() => {});
  }, [venueId, live]);

  useEffect(() => {
    if (!venueId) return;
    let active = true;
    setError("");
    apiFetch<DashboardData>(`/api/venues/${venueId}/retail/dashboard?period=${selected.period}&year=${selected.year}&month=${selected.month}`)
      .then(data => { if (active) setLoaded({ data, view: selected }); })
      .catch(err => { if (active) setError(err.message || tr("Ma'lumotni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [venueId, selected, live]);

  const { period, year, month } = selected;
  const selectClass = "h-9 rounded-md border border-input bg-input text-foreground px-2 text-sm";
  const spinner = <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  const content = () => {
    if (error) return <Card><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>;
    if (!loaded) return spinner;
    const { data, view } = loaded;
    const { metrics: m } = data;
    const iconClass = "h-4 w-4 shrink-0";
    const when = view.period === "day" ? tr("{0} {1}, kunlar bo'yicha", MONTHS[view.month - 1], view.year) : tr("{0}-yil, oylar bo'yicha", view.year);
    const empty = tr("Bu davrda ma'lumot yo'q");
    return (
      <>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {m.revenue && <MetricCard title={tr("Savdo")} icon={<ShoppingCart className={iconClass} />} metric={m.revenue} view={view} />}
          {m.profit && <MetricCard title={tr("Sof foyda")} icon={<TrendingUp className={iconClass} />} metric={m.profit} view={view} color={PALETTE[theme].profit} />}
          {m.sales && <MetricCard title={tr("Sotuvlar soni")} icon={<Receipt className={iconClass} />} metric={m.sales} view={view} format={fmtCount} />}
          {m.averageCheck && <MetricCard title={tr("O'rtacha chek")} icon={<Calculator className={iconClass} />} metric={m.averageCheck} view={view} />}
          {m.expenses && <MetricCard title={tr("Xarajatlar")} icon={<TrendingDown className={iconClass} />} metric={m.expenses} view={view} />}
          {m.debtGiven && (
            <MetricCard
              title={tr("Qarzga berilgan")} icon={<HandCoins className={iconClass} />} metric={m.debtGiven} view={view}
              note={data.remainingDebt > 0 ? tr("Hozirgi jami qarz: {0} ({1} ta mijoz)", fmt(data.remainingDebt), data.debtorsCount) : undefined}
            />
          )}
          {m.debtCollected && <MetricCard title={tr("Undirilgan qarz")} icon={<Wallet className={iconClass} />} metric={m.debtCollected} view={view} />}
          <Card>
            <CardContent className="p-4">
              <div className="text-sm font-medium text-muted-foreground flex items-center gap-1.5"><AlertTriangle className={iconClass} />{" "}{tr("Kam qolgan")}</div>
              <div className="text-xl font-bold mt-1 text-amber-500">{tr("{0} ta", alerts.length)}</div>
              <div className="text-xs text-muted-foreground">{tr("qoldig'i {0} va undan kam", LOW_STOCK_LIMIT)}</div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <TopCard
            title={tr("Eng ko'p sotilgan mahsulotlar")} subtitle={tr("Savdo summasi. {0}", when)} icon={<Package className="h-5 w-5" />}
            items={data.topProducts} view={view} empty={empty}
            main={i => fmt(i.totalExact ?? i.total)} detail={i => tr("{0} {1} sotilgan", fmtQty(i.quantity ?? 0), trv(i.unit || "dona"))}
          />
          {data.topProfit && (
            <TopCard
              title={tr("Eng ko'p foyda keltirgan mahsulotlar")} subtitle={tr("Savdo − tannarx. {0}", when)} icon={<TrendingUp className="h-5 w-5" />}
              items={data.topProfit} view={view} empty={empty}
              main={i => fmt(i.totalExact ?? i.total)} detail={i => tr("{0} {1} sotilgan", fmtQty(i.quantity ?? 0), trv(i.unit || "dona"))}
            />
          )}
          <TopCard
            title={tr("Top kassirlar")} subtitle={tr("Savdo summasi. {0}", when)} icon={<Users className="h-5 w-5" />}
            items={data.topCashiers} view={view} empty={empty}
            main={i => fmt(i.totalExact ?? i.total)} detail={i => tr("{0} ta sotuv", i.count ?? 0)}
          />
          <TopCard
            title={tr("Top qarzlar")} subtitle={tr("Grafikda qarzga olingan summa. {0}", when)} icon={<HandCoins className="h-5 w-5" />}
            items={data.topDebtors} view={view} empty={empty}
            main={i => (i.remaining ? tr("Qarzi: {0}", fmt(i.remaining)) : tr("Qarzi yo'q"))} detail={i => tr("Shu davrda olgan: {0}", fmt(i.total))}
          />
        </div>
      </>
    );
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <LayoutDashboard className="h-6 w-6" />
          {tr("Do'kon Boshqaruvi")}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {([["day", tr("Kunlar")], ["month", tr("Oylar")]] as const).map(([key, name]) => (
            <Button key={key} size="sm" aria-pressed={period === key} variant={period === key ? "default" : "outline"} onClick={() => setSelected({ ...selected, period: key })}>{name}</Button>
          ))}
          {period === "day" && (
            <select aria-label={tr("Oy")} value={month} onChange={e => setSelected({ ...selected, month: Number(e.target.value) })} className={selectClass}>
              {MONTHS.map((name, i) => <option key={name} value={i + 1} disabled={year === today.year && i + 1 > today.month}>{name}</option>)}
            </select>
          )}
          <select
            aria-label={tr("Yil")} value={year} className={selectClass}
            onChange={e => {
              const y = Number(e.target.value);
              setSelected({ ...selected, year: y, month: y === today.year ? Math.min(month, today.month) : month });
            }}
          >
            {Array.from({ length: 5 }, (_, i) => today.year - i).map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {content()}

      {alerts.length > 0 && (
        <Card className="border-amber-500/50">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2 text-amber-500">
              <AlertTriangle className="h-5 w-5" />
              {tr("Kam qolgan mahsulotlar")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {alerts.map(a => (
                <div key={a.id} className="flex justify-between items-center p-2 rounded bg-amber-500/10">
                  <span className="font-medium">{a.name}</span>
                  <span className="text-sm">
                    <span className="text-red-500 font-bold">{a.quantity > 0 ? tr("{0} {1} qoldi", fmtQty(a.quantity), trv(a.unit)) : tr("Tugagan")}</span>
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

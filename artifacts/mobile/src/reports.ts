// Hisobot turlari va davr hisobi (serverdagi ProfitReport, RetailDashboardData bilan bir xil)
import type { Product } from "./api";
import { exactSum } from "./money.ts";
import { tr } from "./i18n.ts";

export type Totals = { revenue: number; cost: number; expenses: number; profit: number; salesCount: number; exact: Record<"revenue" | "cost" | "expenses" | "profit", string> };
export type Point = Totals & { date: string };
export type Series = { totals: Totals; points: Point[] };
export type ProfitReport = { today: Totals; daily: Series; monthly: Series; yearly: Series; missingCost: string[] };
export type Period = "daily" | "monthly" | "yearly";

export type Metric = { total: number | null; today: number | null; totalExact: string | null; todayExact: string | null; values: (number | null)[] };
export type TopItem = { id: number | null; name: string; total: number; totalExact: string | null; quantity: number | null; unit: string | null; count: number | null; remaining: number | null; values: number[] };
export type Overview = {
  metrics: Partial<Record<"revenue" | "sales" | "averageCheck" | "debtGiven" | "debtCollected" | "profit" | "expenses", Metric>>;
  remainingDebt: number; debtorsCount: number; topProducts: TopItem[]; topCashiers: TopItem[]; topDebtors: TopItem[]; topProfit: TopItem[] | null;
};
export type Forecast = {
  history: { date: string; actual: number }[]; forecast: { date: string; predicted: number; low: number | null; high: number | null }[];
  historyDays: number; minDays: number; model: { name: string; tests: number; errorPct: number | null } | null;
  summary: { totalPredicted: number; avgDaily: number; trend: string; growthPct: number | null };
};
export type FinancePoint = { label: string; revenue: number; expenses: number; profit: number };
export type FinanceSummary = { totalRevenueExact: string; totalExpensesExact: string; netProfitExact: string; costExact: string; otherExact: string; lossExact: string; purchasesExact: string; missingCost: string[] };

export const MONTHS = [tr("Yanvar"), tr("Fevral"), tr("Mart"), tr("Aprel"), tr("May"), tr("Iyun"), tr("Iyul"), tr("Avgust"), tr("Sentabr"), tr("Oktabr"), tr("Noyabr"), tr("Dekabr")];
const MONTHS_SHORT = [tr("Yan"), tr("Fev"), tr("Mar"), tr("Apr"), tr("May"), tr("Iyn"), tr("Iyl"), tr("Avg"), tr("Sen"), tr("Okt"), tr("Noy"), tr("Dek")];
export type When = { year: number; month: number };
export const thisMonth = (): When => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1 }; };

/** Oldingi yoki keyingi davr; kelajak va 5 yildan eskisi ochilmaydi (null). */
export function move(w: When, step: number, by: "month" | "year", today: When): When | null {
  const total = by === "month" ? w.year * 12 + w.month - 1 + step : (w.year + step) * 12 + w.month - 1;
  const next = { year: Math.floor(total / 12), month: (total % 12) + 1 };
  if (next.year > today.year || next.year < today.year - 4) return null;
  if (next.year === today.year && next.month > today.month) return by === "year" ? today : null;
  return next;
}

/** O'q yorliqlari va nuqta nomi. Oyning kelmagan kunlari ham o'qda turadi, chizig'i bo'sh qoladi. */
export function axis(period: Period, { year, month }: When, points: { date: string }[] = []) {
  if (period === "yearly") return { labels: points.map(p => p.date.slice(0, 4)), title: (i: number) => tr("{0}-yil", points[i]?.date.slice(0, 4)) };
  if (period === "monthly") return { labels: MONTHS_SHORT, title: (i: number) => `${MONTHS[i]} ${year}` };
  return { labels: Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => String(i + 1)), title: (i: number) => `${i + 1}-${MONTHS[month - 1].toLowerCase()} ${year}` };
}
/** Qiymatlarni o'q uzunligiga yetkazadi. */
export const pad = (values: (number | null)[], length: number): (number | null)[] => Array.from({ length }, (_, i) => values[i] ?? null);
export const periodName = (period: Period, { year, month }: When) =>
  period === "daily" ? tr("{0} {1}, kunlar bo'yicha", MONTHS[month - 1], year) : period === "monthly" ? tr("{0}-yil, oylar bo'yicha", year) : tr("So'nggi 5 yil");

const saleValue = (p: Product) => [p.stock ?? 0, p.price];
const costValue = (p: Product) => p.stockCostExact ?? p.stockCost ?? 0;
/** Ombordagi haqiqiy qoldiq: sotuv narxida va tan narxda, jami va kategoriyalar bo'yicha. */
export function stockReport(products: Product[]) {
  const have = products.filter(p => (p.stock ?? 0) > 0);
  const groups = new Map<string, Product[]>();
  for (const p of have) groups.set(p.category || "Boshqa", [...(groups.get(p.category || "Boshqa") ?? []), p]);
  const sale = exactSum(products.map(saleValue)), cost = exactSum(products.map(costValue));
  return {
    sale, cost, margin: exactSum([sale, [cost, -1]]), kinds: have.length,
    noCost: have.filter(p => !Number(costValue(p))).map(p => p.name),
    categories: [...groups].map(([name, rows]) => ({ name, kinds: rows.length, sale: exactSum(rows.map(saleValue)) })).sort((a, b) => Number(b.sale) - Number(a.sale)),
    products: have.map(p => ({ product: p, sale: exactSum([saleValue(p)]) })).sort((a, b) => Number(b.sale) - Number(a.sale)),
  };
}

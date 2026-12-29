// Korxona hisobotlari: saytdagi "Boshqaruv", "Hisobotlar", "Omborxona" va "AI Analytics" grafiklari
import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";

import type { Product } from "./api";
import { Bars, CHART, ColumnChart, LineChart, Spark, type Values } from "./charts";
import { Chips, Empty, IconButton, kit, Page, Pair, SearchBox, Small, Stat, Stats, Waiting } from "./kit";
import { exactSum, formatMoney, formatNumber } from "./money";
import {
  axis, MONTHS, move, pad, periodName, stockReport, thisMonth,
  type FinancePoint, type FinanceSummary, type Forecast, type Metric, type Overview, type Period, type ProfitReport, type TopItem, type When,
} from "./reports";
import { stockAttention } from "./retail";
import { useLoad, useUser } from "./session";
import { LOW_STOCK_LIMIT, stockText } from "./stock";
import { colors, styles } from "./ui";
import { tr, trv } from "./i18n";

export function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={[styles.card, { gap: 10 }]}>
      <View><Text style={kit.bold}>{title}</Text>{note ? <Text style={[styles.muted, { fontSize: 13 }]}>{note}</Text> : null}</View>
      {children}
    </View>
  );
}
const Warn = ({ children }: { children: ReactNode }) => (
  <View style={[styles.card, { borderColor: "#F59E0B", padding: 12 }]}><Text style={{ color: "#92400E", fontSize: 13 }}>{children}</Text></View>
);
export function MissingCost({ names }: { names: string[] }) {
  if (!names.length) return null;
  return <Warn>{tr("Tannarxi yozilmagan, shuning uchun sof foyda haqiqiydan ko'p chiqadi: {0}{1}", names.slice(0, 10).join(", "), names.length > 10 ? ` ${tr("va yana {0} ta", names.length - 10)}` : "")}</Warn>;
}

/** ‹ Dekabr 2026 › */
export function WhenPicker({ when, by, onChange }: { when: When; by: "month" | "year"; onChange: (w: When) => void }) {
  const today = thisMonth(), before = move(when, -1, by, today), after = move(when, 1, by, today);
  return (
    <View style={kit.between}>
      <IconButton icon="chevron-back" label={tr("Oldingi davr")} disabled={!before} onPress={() => { if (before) onChange(before); }} />
      <Text style={kit.bold}>{by === "month" ? `${MONTHS[when.month - 1]} ${when.year}` : tr("{0}-yil", when.year)}</Text>
      <IconButton icon="chevron-forward" label={tr("Keyingi davr")} disabled={!after} onPress={() => { if (after) onChange(after); }} />
    </View>
  );
}

function MetricCard({ title, metric, color = CHART.revenue, count, note, length }: { title: string; metric?: Metric; color?: string; count?: boolean; note?: string; length: number }) {
  if (!metric) return null;
  const show = (exact: string | null, n: number | null) => (n === null ? "—" : count ? tr("{0} ta", formatNumber(n)) : formatMoney(exact ?? n));
  return (
    <View style={kit.stat}>
      <Text style={[styles.muted, { fontSize: 13 }]}>{title}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 18, fontWeight: "700", color: (metric.total ?? 0) < 0 ? colors.danger : colors.text }}>{show(metric.totalExact, metric.total)}</Text>
      <Text style={[styles.muted, { fontSize: 12 }]}>{tr("Bugun: {0}", show(metric.todayExact, metric.today))}</Text>
      {note ? <Text style={{ fontSize: 12, color: colors.danger }}>{note}</Text> : null}
      <Spark values={pad(metric.values, length)} color={color} />
    </View>
  );
}

function Top({ title, note, items, labels, pointTitle, main, detail }: {
  title: string; note: string; items: TopItem[]; labels: string[]; pointTitle: (i: number) => string; main: (i: TopItem) => string; detail: (i: TopItem) => string;
}) {
  return (
    <Card title={title} note={note}>
      {items.length ? (
        <>
          <LineChart labels={labels} pointTitle={pointTitle} height={200} label={`${title}: ${items.map(i => `${i.name} ${main(i)}`).join(", ")}`}
            lines={items.map((it, i) => ({ name: it.name, color: CHART.series[i], values: pad(it.values, labels.length) }))} />
          {items.map((it, i) => (
            <View key={it.id ?? "unknown"} style={[kit.row, { borderTopWidth: 1, borderColor: CHART.grid, paddingTop: 8 }]}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: CHART.series[i] }} />
              <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: "600" }}>{i + 1}. {it.name}</Text><Text style={[styles.muted, { fontSize: 12 }]}>{detail(it)}</Text></View>
              <Text style={{ maxWidth: "55%", textAlign: "right", fontWeight: "700", color: colors.text }}>{main(it)}</Text>
            </View>
          ))}
        </>
      ) : <Empty>{tr("Bu davrda ma'lumot yo'q")}</Empty>}
    </Card>
  );
}

export function OverviewView() {
  const { venueId } = useUser();
  const [period, setPeriod] = useState<"day" | "month">("day");
  const [when, setWhen] = useState(thisMonth);
  const { data, error, load, refresh, refreshing } = useLoad<Overview>(`/api/venues/${venueId}/retail/dashboard?period=${period}&year=${when.year}&month=${when.month}`);
  const kind = period === "day" ? "daily" : "monthly", { labels, title } = axis(kind, when), note = periodName(kind, when), n = labels.length;
  const m = data?.metrics, sold = (i: TopItem) => tr("{0} {1} sotilgan", formatNumber(i.quantity ?? 0), trv(i.unit || "dona")), total = (i: TopItem) => formatMoney(i.totalExact ?? i.total);
  const common = { labels, pointTitle: title };
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <Chips value={period} options={[["day", tr("Kunlar")], ["month", tr("Oylar")]]} onChange={setPeriod} />
      <WhenPicker when={when} by={period === "day" ? "month" : "year"} onChange={setWhen} />
      {error && data ? <Text style={styles.error}>{error}</Text> : null}
      {!data || !m ? <Waiting error={error} onRetry={load} /> : (
        <>
          <Stats>
            <MetricCard title={tr("Savdo")} metric={m.revenue} length={n} />
            <MetricCard title={tr("Sof foyda")} metric={m.profit} color={CHART.profit} length={n} />
            <MetricCard title={tr("Xarajatlar")} metric={m.expenses} length={n} />
            <MetricCard title={tr("Sotuvlar soni")} metric={m.sales} count length={n} />
            <MetricCard title={tr("O'rtacha chek")} metric={m.averageCheck} length={n} />
            <MetricCard title={tr("Undirilgan qarz")} metric={m.debtCollected} length={n} />
            <MetricCard title={tr("Qarzga berilgan")} metric={m.debtGiven} length={n} note={data.remainingDebt > 0 ? tr("Hozirgi jami qarz: {0} ({1} ta mijoz)", formatMoney(data.remainingDebt), data.debtorsCount) : undefined} />
          </Stats>
          <Top {...common} title={tr("Eng ko'p sotilgan mahsulotlar")} note={tr("Savdo summasi. {0}", note)} items={data.topProducts} main={total} detail={sold} />
          {data.topProfit ? <Top {...common} title={tr("Eng ko'p foyda keltirgan mahsulotlar")} note={tr("Savdo − tannarx. {0}", note)} items={data.topProfit} main={total} detail={sold} /> : null}
          <Top {...common} title={tr("Top kassirlar")} note={tr("Savdo summasi. {0}", note)} items={data.topCashiers} main={total} detail={i => tr("{0} ta sotuv", i.count ?? 0)} />
          <Top {...common} title={tr("Top qarzlar")} note={tr("Grafikda qarzga olingan summa. {0}", note)} items={data.topDebtors}
            main={i => (i.remaining ? tr("Qarzi: {0}", formatMoney(i.remaining)) : tr("Qarzi yo'q"))} detail={i => tr("Shu davrda olgan: {0}", formatMoney(i.total))} />
        </>
      )}
    </Page>
  );
}

export function ProfitChart({ report, period, when }: { report: ProfitReport; period: Period; when: When }) {
  const { points } = report[period], { labels, title } = axis(period, when, points), note = periodName(period, when);
  return (
    <LineChart fill labels={labels} pointTitle={title} label={tr("Daromad va sof foyda, {0}", note)} lines={[
      { name: tr("Daromad"), color: CHART.revenue, values: pad(points.map(p => p.revenue), labels.length) },
      { name: tr("Sof foyda"), color: CHART.profit, values: pad(points.map(p => p.profit), labels.length) },
    ]} />
  );
}

export function ProfitView() {
  const { venueId } = useUser();
  const [period, setPeriod] = useState<Period>("daily");
  const [when, setWhen] = useState(thisMonth);
  const [table, setTable] = useState(false);
  const { data, error, load, refresh, refreshing } = useLoad<ProfitReport>(`/api/venues/${venueId}/retail/profit-report?year=${when.year}&month=${when.month}`);
  const series = data?.[period], t = series?.totals, note = periodName(period, when);
  const name = axis(period, when, series?.points).title;
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <Chips value={period} options={[["daily", tr("Kunlik")], ["monthly", tr("Oylik")], ["yearly", tr("Yillik")]]} onChange={setPeriod} />
      {period === "yearly" ? null : <WhenPicker when={when} by={period === "daily" ? "month" : "year"} onChange={setWhen} />}
      {error && data ? <Text style={styles.error}>{error}</Text> : null}
      {!data || !t || !series ? <Waiting error={error} onRetry={load} /> : (
        <>
          <Stats>
            <Stat label={tr("Daromad")} value={formatMoney(t.exact.revenue)} note={tr("{0} ta sotuv", t.salesCount)} />
            <Stat label={tr("Sof foyda")} value={formatMoney(t.exact.profit)} tone={t.profit < 0 ? "bad" : undefined} note={note} />
          </Stats>
          <MissingCost names={data.missingCost} />
          <Card title={tr("Daromad va sof foyda")} note={note}><ProfitChart report={data} period={period} when={when} /></Card>
          <Card title={tr("Sof foyda qanday chiqdi")} note={tr("Daromad − tannarx − xarajatlar")}>
            <Bars rows={[
              { name: tr("Daromad"), value: t.revenue, text: formatMoney(t.exact.revenue), color: CHART.revenue },
              { name: tr("− Tannarx"), value: t.cost, text: formatMoney(t.exact.cost), color: CHART.neutral },
              { name: tr("− Xarajatlar"), value: t.expenses, text: formatMoney(t.exact.expenses), color: CHART.neutral },
              { name: tr("Sof foyda"), value: t.profit, text: formatMoney(t.exact.profit), color: CHART.profit },
            ]} />
          </Card>
          <Small title={table ? tr("Jadvalni yopish") : tr("Raqamlar jadvali")} icon="list-outline" onPress={() => setTable(!table)} />
          {table ? series.points.map((p, i) => (p.salesCount || p.expenses || p.revenue ? (
            <View key={p.date} style={[styles.card, { padding: 12 }]}>
              <View style={kit.between}><Text style={kit.bold}>{name(i)}</Text><Text style={styles.muted}>{tr("{0} ta sotuv", p.salesCount)}</Text></View>
              <Pair label={tr("Daromad")} value={p.exact.revenue} /><Pair label={tr("Tannarx")} value={p.exact.cost} /><Pair label={tr("Xarajatlar")} value={p.exact.expenses} /><Pair label={tr("Sof foyda")} value={p.exact.profit} bold />
            </View>
          ) : null)) : null}
        </>
      )}
    </Page>
  );
}

export function StockView() {
  const { venueId } = useUser();
  const [search, setSearch] = useState("");
  const [all, setAll] = useState(false);
  const { data, error, load, refresh, refreshing } = useLoad<Product[]>(`/api/venues/${venueId}/products`);
  if (!data) return <Waiting error={error} onRetry={load} />;
  const r = stockReport(data), s = stockAttention(data), word = search.trim().toLowerCase();
  const rows = r.products.filter(x => x.product.name.toLowerCase().includes(word)), shown = all ? rows : rows.slice(0, 20);
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Stats>
        <Stat label={tr("Qoldiq, sotuv narxida")} value={formatMoney(r.sale)} note={tr("{0} xil mahsulot bor", r.kinds)} />
        <Stat label={tr("Qoldiq, tan narxda")} value={formatMoney(r.cost)} note={tr("xaridga ketgan pul")} />
        <Stat label={tr("Hammasi sotilsa, foyda")} value={formatMoney(r.margin)} note={tr("xarajatlarsiz")} tone={Number(r.margin) < 0 ? "bad" : undefined} />
        <Stat label={tr("Kam qolgan va tugagan")} value={tr("{0} ta", s.low.length)} note={tr("qoldig'i {0} va undan kam", LOW_STOCK_LIMIT)} tone={s.low.length ? "warn" : undefined} />
      </Stats>
      <MissingCost names={r.noCost} />
      <Card title={tr("Kategoriyalar bo'yicha qoldiq")} note={tr("Sotuv narxida")}>
        {r.categories.length ? <Bars rows={r.categories.map(c => ({ name: trv(c.name), value: Number(c.sale), text: formatMoney(c.sale), color: CHART.revenue, note: tr("{0} xil mahsulot", c.kinds) }))} /> : <Empty>{tr("Omborda mahsulot yo'q")}</Empty>}
      </Card>
      <Card title={tr("Mahsulotlar qoldig'i ({0})", rows.length)} note={tr("Qiymati kattasi birinchi")}>
        <SearchBox value={search} onChange={setSearch} placeholder={tr("Mahsulot nomi")} />
        {shown.map(({ product: p, sale }) => (
          <View key={p.id} style={[kit.between, { borderTopWidth: 1, borderColor: CHART.grid, paddingTop: 8 }]}>
            <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: "600" }}>{p.name}</Text><Text style={{ color: (p.stock ?? 0) <= LOW_STOCK_LIMIT ? "#B45309" : colors.muted }}>{stockText(p)}</Text></View>
            <Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(sale)}</Text>
          </View>
        ))}
        {rows.length > shown.length ? <Small title={tr("Hammasini ko'rsatish ({0})", rows.length)} onPress={() => setAll(true)} /> : null}
        {!rows.length ? <Empty>{tr("Mahsulot topilmadi")}</Empty> : null}
      </Card>
    </Page>
  );
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
export function ForecastView() {
  const { venueId } = useUser();
  const { data: body, error, load, refresh, refreshing } = useLoad<{ data: Forecast }>(`/api/venues/${venueId}/ai/sales-forecast`);
  const data = body?.data;
  if (!data) return <Waiting error={error} onRetry={load} />;
  const { history, forecast, summary, model } = data, days = [...history, ...forecast];
  const growth = summary.growthPct, before: Values = history.map(() => null);
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      {!forecast.length ? <Empty>{tr("Prognoz uchun kamida {0} kunlik savdo tarixi kerak (bugundan tashqari). Hozir: {1} kun.", data.minDays, data.historyDays)}</Empty> : (
        <>
          <Stats>
            <Stat label={tr("Keyingi 7 kun (taxmin)")} value={formatMoney(summary.totalPredicted)} note={growth == null ? undefined : Math.abs(growth) < 0.05 ? tr("o'zgarmagan") : `${formatNumber(Math.abs(growth).toFixed(1))}% ${growth >= 0 ? tr("ko'p") : tr("kam")}`} />
            <Stat label={tr("Kunlik o'rtacha")} value={formatMoney(summary.avgDaily)} note={tr("oxirgi 28 kun")} />
          </Stats>
          <Card title={tr("Oxirgi 14 kun va keyingi 7 kun")} note={tr("Yo'nalish: {0}", summary.trend === "up" ? tr("o'sish") : summary.trend === "down" ? tr("pasayish") : tr("barqaror"))}>
            <ColumnChart together labels={days.map(d => ddmm(d.date))} pointTitle={i => `${ddmm(days[i].date)}.${days[i].date.slice(0, 4)}`} label={tr("Haqiqiy savdo va prognoz")}
              series={[
                { name: tr("Haqiqiy savdo"), color: "#64748b", values: [...history.map(d => d.actual), ...forecast.map(() => null)] },
                { name: tr("Prognoz"), color: CHART.revenue, values: [...before, ...forecast.map(d => d.predicted)] },
              ]}
              ranges={[...history.map(() => null), ...forecast.map(d => (d.low == null || d.high == null ? null : [d.low, d.high] as [number, number]))]} />
            {forecast[0].low != null ? <Text style={[styles.muted, { fontSize: 12 }]}>{tr("Ustundagi chiziq: 10 kundan taxminan 8 tasida haqiqiy savdo shu oraliqqa tushadi.")}</Text> : null}
            {model ? <Text style={[styles.muted, { fontSize: 12 }]}>{tr("Usul: {0}. {1}", model.name, model.errorPct == null ? tr("Aniqligini o'lchash uchun savdo tarixi hali yetarli emas.") : tr("O'tgan kunlarda o'rtacha {0}% ga adashgan.", formatNumber(model.errorPct)))}</Text> : null}
          </Card>
        </>
      )}
    </Page>
  );
}

/** Restoran va kafe admini: daromad, xarajat, sof foyda. */
export function RestaurantView() {
  const { venueId } = useUser();
  const [period, setPeriod] = useState<"day" | "month" | "year">("month");
  const sum = useLoad<FinanceSummary>(`/api/venues/${venueId}/finance/summary?period=${period}`), chart = useLoad<FinancePoint[]>(`/api/venues/${venueId}/finance/chart?period=${period}`);
  const error = sum.error || chart.error, rows = chart.data ?? [];
  const common = { labels: rows.map(r => r.label), pointTitle: (i: number) => (period === "day" ? tr("Soat {0}", rows[i].label) : period === "month" ? `${rows[i].label}-${MONTHS[new Date().getMonth()].toLowerCase()}` : MONTHS[i]) };
  return (
    <Page refreshing={sum.refreshing} onRefresh={() => { sum.refresh(); chart.load(); }}>
      <Chips value={period} options={[["day", tr("Bugun")], ["month", tr("Oylik")], ["year", tr("Yillik")]]} onChange={setPeriod} />
      {!sum.data || !chart.data ? <Waiting error={error} onRetry={() => { sum.load(); chart.load(); }} /> : (
        <>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Stats>
            <Stat label={tr("Daromad")} value={formatMoney(sum.data.totalRevenueExact)} />
            <Stat label={tr("Sotilganlar tannarxi")} value={formatMoney(sum.data.costExact)} />
            <Stat label={tr("Boshqa xarajatlar")} value={formatMoney(exactSum([sum.data.otherExact, sum.data.lossExact]))} note={Number(sum.data.lossExact) > 0 ? tr("shundan isrof {0}", formatMoney(sum.data.lossExact)) : undefined} />
            <Stat label={tr("Sof foyda")} value={formatMoney(sum.data.netProfitExact)} tone={Number(sum.data.netProfitExact) < 0 ? "bad" : undefined} />
          </Stats>
          {Number(sum.data.purchasesExact) > 0 ? <Text style={styles.muted}>{tr("Shu davrda omborga {0} so'mlik yuk olingan. U foydadan birdan emas, sotilgan sari tannarx bo'lib ayiriladi.", formatNumber(sum.data.purchasesExact))}</Text> : null}
          {sum.data.missingCost.length ? <Text style={styles.error}>{tr("Tannarxi kiritilmagan, shuning uchun foyda haqiqiydan katta ko'rinyapti: {0}. Mahsulotga retsept yoki tan narx yozing.", sum.data.missingCost.join(", "))}</Text> : null}
          <Card title={tr("Daromad va xarajatlar")}>
            <ColumnChart {...common} label={tr("Daromad va xarajatlar")} series={[
              { name: tr("Daromad"), color: CHART.revenue, values: rows.map(r => r.revenue) }, { name: tr("Xarajatlar"), color: CHART.neutral, values: rows.map(r => r.expenses) },
            ]} />
          </Card>
          <Card title={tr("Sof foyda")}><LineChart {...common} fill label={tr("Sof foyda")} lines={[{ name: tr("Sof foyda"), color: CHART.profit, values: rows.map(r => r.profit) }]} /></Card>
        </>
      )}
    </Page>
  );
}

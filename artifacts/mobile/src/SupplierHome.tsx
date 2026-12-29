// Ta'minotchi bosh sahifasi: saytdagi /supplier/dashboard kartalari va grafiklari
import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { Bars, CHART, ColumnChart, LineChart, type Values } from "./charts";
import { Empty, Page, Small, Stat, Stats, Waiting } from "./kit";
import { compact, formatMoney, formatNumber } from "./money";
import { axis, thisMonth } from "./reports";
import { Card, WhenPicker } from "./ReportViews";
import { useLoad } from "./session";
import { acceptRate, average, type SupplierReport } from "./supplier";
import { styles } from "./ui";
import { tr, trv } from "./i18n";

const [blue, orange, green, amber, pink] = CHART.series;
const count = (n: number) => tr("{0} ta", n);

export function SupplierHome() {
  const [when, setWhen] = useState(thisMonth);
  const { data, error, load, refresh, refreshing } = useLoad<SupplierReport>(`/api/supplier/report?year=${when.year}`);
  const now = thisMonth(), t = data?.totals, month = data && when.year === now.year ? data.points[now.month - 1] : null;
  const { labels, title } = axis("monthly", when), common = { labels, pointTitle: title };
  // Hali kelmagan oylar chiziqda nolga tushib ketmaydi
  const last = !data || when.year < now.year ? 11 : Math.max(now.month - 1, data.points.reduce((m, p, i) => (p.sentCount ? i : m), 0));
  const line = (get: (p: SupplierReport["points"][number]) => number | null): Values => (data?.points ?? []).map((p, i) => (i <= last ? get(p) : null));
  const each = (get: (p: SupplierReport["points"][number]) => number): Values => (data?.points ?? []).map(get);
  const note = (text: string) => tr("{0}, {1}-yil", text, when.year);
  const shops = (data?.byShop ?? []).filter(s => Number(s.accepted) > 0).slice(0, 8), goods = (data?.products ?? []).slice(0, 8);
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <WhenPicker when={when} by="year" onChange={setWhen} />
      {error && data ? <Text style={styles.error}>{error}</Text> : null}
      {!data || !t ? <Waiting error={error} onRetry={load} /> : (
        <>
          <Stats>
            <Stat label={tr("Qabul qilingan summa")} value={formatMoney(t.accepted)} note={month ? tr("Shu oy: {0}", formatMoney(month.accepted)) : undefined} />
            <Stat label={tr("Kutilayotgan summa")} value={formatMoney(t.pending)} note={month ? tr("Shu oy: {0}", formatMoney(month.pending)) : undefined} tone={t.pendingCount ? "warn" : undefined} />
            <Stat label={tr("Yuborilgan yuk xatlari")} value={count(t.sentCount)} note={month ? tr("Shu oy: {0}", count(month.sentCount)) : undefined} />
            <Stat label={tr("Yuk yuborilgan korxonalar")} value={tr("{0} / {1} ta", t.shops, data.byShop.length)} note={month ? tr("Shu oy: {0}", count(month.shops)) : undefined} />
          </Stats>
          <Small title={tr("Yuk xatlarim")} icon="document-text-outline" solid onPress={() => router.push("/waybills")} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Small title={tr("Korxonalarim")} icon="storefront-outline" onPress={() => router.push("/shops")} />
            <Small title={tr("Hisobotlarim")} icon="bar-chart-outline" onPress={() => router.push("/reports")} />
          </View>
          {!t.sentCount ? <Empty>{tr("{0}-yilda yuk xati yuborilmagan. Grafiklar birinchi yuk xatidan keyin chiqadi.", when.year)}</Empty> : (
            <>
              <Card title={tr("Yuk xatlari summasi")} note={tr("Yuborilgan va do'kon qabul qilgan, oylar bo'yicha")}>
                <LineChart {...common} label={note(tr("Yuk xatlari summasi"))} lines={[{ name: tr("Yuborilgan"), color: orange, values: line(p => Number(p.sent)) }, { name: tr("Qabul qilingan"), color: green, values: line(p => Number(p.accepted)) }]} />
              </Card>
              <Card title={tr("Yuk xatlari soni")} note={tr("Holati bo'yicha, har oy")}>
                <ColumnChart {...common} stacked whole format={count} label={note(tr("Yuk xatlari soni"))} series={[
                  { name: tr("Qabul qilingan"), color: green, values: each(p => p.acceptedCount) }, { name: tr("Kutilmoqda"), color: amber, values: each(p => p.pendingCount) }, { name: tr("Rad etilgan"), color: pink, values: each(p => p.rejectedCount) }]} />
              </Card>
              <Card title={tr("O'rtacha yuk xati")} note={tr("Bitta qabul qilingan yuk xatining o'rtacha summasi")}>
                <LineChart {...common} label={note(tr("O'rtacha yuk xati"))} lines={[{ name: tr("O'rtacha"), color: blue, values: line(p => (p.acceptedCount ? Number(average(p)) : null)) }]} />
              </Card>
              <Card title={tr("Faol korxonalar")} note={tr("Shu oyda yuk xati yuborilgan korxonalar soni")}>
                <ColumnChart {...common} whole format={count} label={note(tr("Faol korxonalar"))} series={[{ name: tr("Korxonalar"), color: blue, values: each(p => p.shops) }]} />
              </Card>
              <Card title={tr("Qabul qilish foizi")} note={tr("Do'kon javob bergan yuk xatlaridan qanchasi qabul qilingan")}>
                <LineChart {...common} format={n => `${compact(n)}%`} label={note(tr("Qabul qilish foizi"))} lines={[{ name: tr("Qabul qilingan"), color: green, values: line(acceptRate) }]} />
              </Card>
              <Card title={tr("Korxonalar bo'yicha")} note={tr("{0}-yil, qabul qilingan summa", when.year)}>
                {shops.length ? <Bars rows={shops.map(s => ({ name: s.name, value: Number(s.accepted), text: formatMoney(s.accepted), color: blue }))} /> : <Empty>{tr("Hali qabul qilingan yuk xati yo'q")}</Empty>}
              </Card>
              <Card title={tr("Eng ko'p yetkazilgan mahsulotlar")} note={tr("{0}-yil, qabul qilingan summa", when.year)}>
                {goods.length ? <Bars rows={goods.map(g => ({ name: g.name, value: Number(g.total), text: formatMoney(g.total), color: blue, note: `${formatNumber(g.quantity)} ${trv(g.unit ?? "")}` }))} /> : <Empty>{tr("Hali qabul qilingan yuk xati yo'q")}</Empty>}
              </Card>
            </>
          )}
        </>
      )}
    </Page>
  );
}

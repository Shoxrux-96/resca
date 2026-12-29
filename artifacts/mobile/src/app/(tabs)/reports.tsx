import { useState } from "react";
import { Text, View } from "react-native";

import { Chips, Empty, Heading, kit, Page, Pair, Small, Stat, Stats, Waiting } from "../../kit";
import { formatMoney, formatNumber } from "../../money";
import { countSum, printTables, ruDate, type PrintTable } from "../../print";
import { MONTHS, thisMonth } from "../../reports";
import { WhenPicker } from "../../ReportViews";
import { Select } from "../../Select";
import { useLoad, useUser } from "../../session";
import { acceptRate, average, type SupplierReport, type SupplierStats } from "../../supplier";
import { colors, styles } from "../../ui";
import type { Shop } from "../../waybill";
import { tr, trv } from "../../i18n";

const HEAD = [tr("Yuborilgan"), tr("Qabul qilingan"), tr("Kutilmoqda"), tr("Rad etilgan")];
const cells = (s: SupplierStats) => [countSum(s.sentCount, s.sent), countSum(s.acceptedCount, s.accepted), countSum(s.pendingCount, s.pending), countSum(s.rejectedCount, s.rejected)];

function Rows({ title, rows, empty }: { title: string; rows: (SupplierStats & { title: string })[]; empty: string }) {
  return (
    <>
      <Heading>{title}</Heading>
      {rows.length ? rows.map(r => (
        <View key={r.title} style={[styles.card, { padding: 12 }]}>
          <View style={kit.between}><Text style={[kit.bold, { flex: 1 }]}>{r.title}</Text><Text style={styles.muted}>{tr("{0} ta yuk xati", r.sentCount)}</Text></View>
          <Pair label={tr("Yuborilgan")} value={r.sent} />
          {r.acceptedCount ? <Pair label={tr("Qabul qilingan ({0} ta)", r.acceptedCount)} value={r.accepted} /> : null}
          {r.pendingCount ? <Pair label={tr("Kutilmoqda ({0} ta)", r.pendingCount)} value={r.pending} /> : null}
          {r.rejectedCount ? <Pair label={tr("Rad etilgan ({0} ta)", r.rejectedCount)} value={r.rejected} /> : null}
        </View>
      )) : <Empty>{empty}</Empty>}
    </>
  );
}

export default function SupplierReports() {
  const user = useUser();
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [when, setWhen] = useState(thisMonth);
  const [shopId, setShopId] = useState("");
  const shops = useLoad<Shop[]>("/api/supplier/shops").data ?? [];
  const shop = shops.find(s => String(s.venueId) === shopId); // do'kon kirishni to'xtatsa, filtr unda qolib ketmaydi
  const monthly = period === "month";
  const { data, error, load, refresh, refreshing } = useLoad<SupplierReport>(`/api/supplier/report?year=${when.year}${monthly ? `&month=${when.month}` : ""}${shop ? `&venueId=${shop.venueId}` : ""}`);
  const label = monthly ? `${MONTHS[when.month - 1]} ${when.year}` : tr("{0}-yil", when.year);
  const t = data?.totals, rate = t ? acceptRate(t) : null;
  const points = (data?.points ?? []).filter(p => p.sentCount).map(p => ({ ...p, title: monthly ? ruDate(p.date) : MONTHS[Number(p.date.slice(5, 7)) - 1] }));
  const byShop = (data?.byShop ?? []).filter(s => s.sentCount).map(s => ({ ...s, title: s.name }));
  const print = () => {
    if (!data || !t) return;
    const tables: PrintTable[] = [
      [tr("Jami, so'm"), HEAD, [cells(t)]],
      [monthly ? tr("Kunlar bo'yicha, so'm") : tr("Oylar bo'yicha, so'm"), [monthly ? tr("Sana") : tr("Oy"), ...HEAD], points.map(p => [p.title, ...cells(p)])],
      [tr("Korxonalar bo'yicha, so'm"), [tr("Korxona"), ...HEAD], byShop.map(s => [s.title, ...cells(s)])],
      [tr("Qabul qilingan mahsulotlar"), [tr("Mahsulot"), tr("Miqdori"), tr("Summasi, so'm")], data.products.map(p => [p.name, `${formatNumber(p.quantity)} ${trv(p.unit ?? "")}`, formatNumber(p.total)])],
    ];
    printTables(tr("{0} — yuk xatlari hisoboti, {1}", [user.name, shop?.name].filter(Boolean).join(" → "), label), tables);
  };
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <Chips value={period} options={[["month", tr("Oylik")], ["year", tr("Yillik")]]} onChange={setPeriod} />
      <WhenPicker when={when} by={period} onChange={setWhen} />
      {shops.length > 1 ? <Select label={tr("Korxona")} value={shop ? shopId : ""} options={[{ value: "", label: tr("Barcha korxonalar") }, ...shops.map(s => ({ value: String(s.venueId), label: s.name }))]} onChange={setShopId} /> : null}
      {error && data ? <Text style={styles.error}>{error}</Text> : null}
      {!data || !t ? <Waiting error={error} onRetry={load} /> : (
        <>
          <Stats>
            <Stat label={tr("Qabul qilingan")} value={formatMoney(t.accepted)} note={tr("{0} ta yuk xati", t.acceptedCount)} />
            <Stat label={tr("Kutilmoqda")} value={formatMoney(t.pending)} note={tr("{0} ta yuk xati", t.pendingCount)} tone={t.pendingCount ? "warn" : undefined} />
            <Stat label={tr("Rad etilgan")} value={formatMoney(t.rejected)} note={tr("{0} ta yuk xati", t.rejectedCount)} tone={t.rejectedCount ? "bad" : undefined} />
            <Stat label={tr("O'rtacha yuk xati")} value={formatMoney(average(t))} note={rate === null ? tr("hali javob yo'q") : tr("qabul qilish: {0}%", formatNumber(rate))} />
          </Stats>
          {t.sentCount ? <Small title={tr("Chop etish / PDF")} icon="print-outline" onPress={print} /> : null}
          <Rows title={monthly ? tr("Kunlar bo'yicha") : tr("Oylar bo'yicha")} rows={points} empty={tr("Bu davrda yuk xati yo'q")} />
          <Rows title={tr("Korxonalar bo'yicha")} rows={byShop} empty={tr("Bu davrda yuk xati yo'q")} />
          <Heading>{tr("Qabul qilingan mahsulotlar ({0})", data.products.length)}</Heading>
          {data.products.length ? data.products.map(p => (
            <View key={`${p.name}-${p.unit}`} style={[styles.card, kit.between, { padding: 12 }]}>
              <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: "600" }}>{p.name}</Text><Text style={styles.muted}>{formatNumber(p.quantity)} {trv(p.unit)}</Text></View>
              <Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(p.total)}</Text>
            </View>
          )) : <Empty>{tr("Bu davrda qabul qilingan mahsulot yo'q")}</Empty>}
          {t.withdrawnCount ? <Text style={styles.muted}>{tr("O'zingiz qaytarib olgan {0} ta yuk xati hisobga kirmagan.", t.withdrawnCount)}</Text> : null}
        </>
      )}
    </Page>
  );
}

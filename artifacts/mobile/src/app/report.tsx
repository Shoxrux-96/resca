import { useState } from "react";
import { Text, View } from "react-native";

import { DateField } from "../DateField";
import { Chips, dayTime, Empty, Heading, isoDay, kit, Page, Stat, Stats, Waiting } from "../kit";
import { exactSum, formatMoney, formatNumber } from "../money";
import { PAY, type MyWork } from "../retail";
import { useLoad, useUser } from "../session";
import { colors, styles } from "../ui";
import { tr, trv } from "../i18n";

export default function Report() {
  const { role } = useUser();
  const [day, setDay] = useState(isoDay(new Date()));
  const [period, setPeriod] = useState<"day" | "month">("day");
  const [y, m] = day.split("-").map(Number);
  const [start, end] = period === "day" ? [day, day] : [`${day.slice(0, 7)}-01`, isoDay(new Date(y, m, 0))];
  const { data, error, load, refresh, refreshing } = useLoad<MyWork>(`/api/retail/my-work?start=${start}&end=${end}`);
  const sum = (cash: boolean) => formatMoney(exactSum((data?.deliveries ?? []).filter(d => (d.paymentType === "cash") === cash).map(d => d.totalAmount)));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 14, paddingBottom: 0, gap: 10 }}>
        <Chips value={period} options={[["day", tr("Kun")], ["month", tr("Oy")]]} onChange={setPeriod} />
        <DateField label={tr("Sana")} value={day} onChange={d => setDay(d || isoDay(new Date()))} />
      </View>
      {!data ? <Waiting error={error} onRetry={load} /> : (
        <Page refreshing={refreshing} onRefresh={refresh}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {role === "warehouse_delivery" ? (
            <>
              <Stats>
                <Stat label={tr("Naqd olganim")} value={sum(true)} />
                <Stat label={tr("Karta va o'tkazma")} value={sum(false)} />
              </Stats>
              <Heading>{tr("Topshirgan buyurtmalarim ({0})", data.deliveries.length)}</Heading>
              {data.deliveries.length ? data.deliveries.map(d => (
                <View key={d.id} style={[styles.card, { padding: 12 }]}>
                  <View style={kit.between}><Text style={{ flex: 1, fontWeight: "600", color: colors.text }}>{d.name}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(d.totalAmount)}</Text></View>
                  <Text style={styles.muted}>{[dayTime(d.at), PAY[d.paymentType] ?? d.paymentType, d.address].filter(Boolean).join(" · ")}</Text>
                </View>
              )) : <Empty>{tr("Topshirilgan buyurtma yo'q")}</Empty>}
            </>
          ) : null}
          <Heading>{tr("Qo'shgan mahsulotlarim ({0})", data.added.length)}</Heading>
          {data.added.length ? data.added.map((a, i) => (
            <View key={`${a.at}-${i}`} style={[styles.card, { padding: 12 }]}>
              <View style={kit.between}><Text style={{ flex: 1, fontWeight: "600", color: colors.text }}>{a.name}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatNumber(a.quantity)} {trv(a.unit)}</Text></View>
              <Text style={styles.muted}>{dayTime(a.at)} · {a.isNew ? tr("Yangi mahsulot") : tr("Kirim")}</Text>
            </View>
          )) : <Empty>{tr("Mahsulot qo'shilmagan")}</Empty>}
        </Page>
      )}
    </View>
  );
}

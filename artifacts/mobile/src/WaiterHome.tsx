// Ofitsiant bosh sahifasi: uzatiladigan taomlar va o'z stollari
import { router } from "expo-router";
import { Alert, Pressable, Text, View } from "react-native";

import { ago, BATCH, batches, drafts, minutes, place, type Batch, type CafeOrder, type CafeWork } from "./cafe";
import { Empty, Heading, isoDay, kit, Page, Pill, Small, Stat, Stats, Waiting } from "./kit";
import { exactSum, formatMoney, formatNumber } from "./money";
import { useLoad, useSend, useUser } from "./session";
import { colors, styles } from "./ui";
import { useNow, useOpenOrders } from "./useCafe";
import { tr } from "./i18n";

export function ReadyBatch({ batch, onServed }: { batch: Batch; onServed: () => void }) {
  const { venueId } = useUser(), { send, busy } = useSend(), now = useNow();
  const serve = async () => {
    try {
      await send(`/api/venues/${venueId}/open-orders/${batch.order.id}/batch/${batch.number}/serve`, undefined, "PATCH");
    } catch (e) {
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
    }
    onServed();
  };
  return (
    <View style={[styles.card, { borderColor: BATCH.ready.color, borderWidth: 2, gap: 8 }]}>
      <View style={kit.between}><Text style={[kit.bold, { flex: 1 }]}>{place(batch.order)}</Text>{batch.sentAt ? <Text style={styles.muted}>{ago(minutes(batch.sentAt, now))}</Text> : null}</View>
      <Text style={{ color: colors.text }}>{batch.items.map(i => `${formatNumber(i.quantity)}× ${i.productName}`).join(", ")}</Text>
      <Small title={tr("Stolga uzatdim")} icon="checkmark-circle-outline" solid disabled={busy} onPress={serve} />
    </View>
  );
}

function MyTable({ orders }: { orders: CafeOrder[] }) {
  const o = orders[0], rounds = batches(orders), closed = orders.every(x => x.waiterClosed), unsent = drafts(orders).length;
  const left = rounds.filter(b => b.status !== "served").length;
  const state = closed ? { label: tr("Kassada"), color: "#7E22CE" } : unsent ? BATCH.draft : left ? { label: tr("Kutilmoqda: {0} tur", left), color: BATCH.preparing.color } : { label: tr("Hammasi uzatildi"), color: BATCH.ready.color };
  return (
    <Pressable accessibilityRole="button" disabled={!o.tableId} onPress={() => router.push({ pathname: "/table", params: { id: o.tableId!, tab: "bill" } })} style={({ pressed }) => [styles.card, { padding: 12 }, pressed && { opacity: 0.7 }]}>
      <View style={kit.between}><Text style={[kit.bold, { flex: 1 }]}>{place(o)}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(exactSum(orders.map(x => x.totalAmount)))}</Text></View>
      <View style={kit.between}><Text numberOfLines={1} style={[styles.muted, { flex: 1 }]}>{orders.flatMap(x => x.items).map(i => i.productName).join(", ")}</Text><Pill {...state} /></View>
    </Pressable>
  );
}

export function WaiterHome() {
  const { venueId } = useUser(), day = isoDay(new Date());
  const orders = useOpenOrders(), work = useLoad<CafeWork>(`/api/venues/${venueId}/my-work?start=${day}&end=${day}`);
  const error = orders.error || work.error;
  if (!orders.data || !work.data) return <Waiting error={error} onRetry={() => { orders.load(); work.load(); }} />;
  const ready = batches(orders.data).filter(b => b.status === "ready");
  const tables = new Map<string, CafeOrder[]>();
  for (const o of orders.data) { const key = o.tableId ? `t${o.tableId}` : `o${o.id}`; tables.set(key, [...(tables.get(key) ?? []), o]); }
  return (
    <Page refreshing={orders.refreshing} onRefresh={() => { orders.refresh(); work.load(); }}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Stats>
        <Stat label={tr("Ochiq stollarim")} value={tr("{0} ta", tables.size)} note={formatMoney(exactSum(orders.data.map(o => o.totalAmount)))} />
        <Stat label={tr("Bugungi savdom")} value={formatMoney(work.data.total)} note={tr("{0} ta to'langan buyurtma", work.data.orders)} />
      </Stats>
      <Small title={tr("Stol tanlash")} icon="grid-outline" solid onPress={() => router.push("/tables")} />
      {ready.length ? <Heading>{tr("Tayyor, olib boring ({0})", ready.length)}</Heading> : null}
      {ready.map(b => <ReadyBatch key={b.key} batch={b} onServed={orders.load} />)}
      <Heading>{tr("Stollarim")}</Heading>
      {tables.size ? [...tables].map(([key, list]) => <MyTable key={key} orders={list} />) : <Empty>{tr("Ochiq stol yo'q. Buyurtma olish uchun stol tanlang")}</Empty>}
    </Page>
  );
}

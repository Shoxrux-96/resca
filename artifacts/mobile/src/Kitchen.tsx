// Oshpaz ekrani: navbatdagi taomlar, eng eskisi birinchi
import Ionicons from "@expo/vector-icons/Ionicons";
import { useKeepAwake } from "expo-keep-awake";
import { useState } from "react";
import { Alert, FlatList, Text, View } from "react-native";

import { ago, BATCH, batches, minutes, place, type Batch } from "./cafe";
import { Chips, Empty, kit, Pill, Waiting } from "./kit";
import { useSend, useUser } from "./session";
import { Button, colors, styles } from "./ui";
import { useNow, useOnlineKitchen, useOpenOrders } from "./useCafe";
import { formatNumber } from "./money";
import { tr } from "./i18n";

type Card = { key: string; title: string; note: string; since: string; status: string; comment: string | null; items: { name: string; quantity: number }[]; path: string; next: string | null };

const LATE = 15, VERY_LATE = 30; // daqiqa

const fromBatch = (venueId: number | null) => (b: Batch): Card => ({
  key: b.key, title: place(b.order), note: [`№ ${b.order.id}`, b.number > 1 ? tr("{0}-tur", b.number) : "", b.order.waiterName ?? ""].filter(Boolean).join(" · "), since: b.sentAt ?? b.order.createdAt, status: b.status, comment: b.order.notes,
  items: b.items.map(i => ({ name: i.productName, quantity: i.quantity })), path: `/api/venues/${venueId}/open-orders/${b.order.id}/batch/${b.number}/status`,
  next: b.status === "sent" ? "preparing" : b.status === "preparing" ? "ready" : null,
});

export function Kitchen() {
  useKeepAwake(); // oshxonada ekran o'chib qolmasin
  const { venueId } = useUser(), { send, busy } = useSend(), now = useNow();
  const { data, error, load, refresh, refreshing } = useOpenOrders();
  const web = useOnlineKitchen();
  const [filter, setFilter] = useState<"todo" | "ready">("todo");
  const [working, setWorking] = useState("");
  if (!data) return <Waiting error={error} onRetry={load} />;

  const cards = [
    ...batches(data).map(fromBatch(venueId)),
    ...(web.data ?? []).map((o): Card => ({
      key: `web-${o.id}`, title: tr("Onlayn № {0}", o.id), note: `${o.deliveryType === "delivery" ? tr("Yetkazish") : tr("Olib ketish")} · ${o.customerName}`, since: o.createdAt, status: "preparing", comment: o.notes,
      items: o.items, path: `/api/venues/${venueId}/online-orders/${o.id}/status`, next: "ready",
    })),
  ].sort((a, b) => a.since.localeCompare(b.since));
  const todo = cards.filter(c => c.next), ready = cards.filter(c => c.status === "ready");

  const move = async (c: Card) => {
    setWorking(c.key);
    try {
      await send(c.path, { status: c.next }, "PATCH");
    } catch (e) {
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
    }
    await Promise.all([load(), web.load()]);
    setWorking("");
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12, gap: 8 }}>
        <Chips value={filter} options={[["todo", tr("Navbatda ({0})", todo.length)], ["ready", tr("Tayyor ({0})", ready.length)]]} onChange={setFilter} />
        {error || web.error ? <Text style={styles.error}>{error || web.error}</Text> : null}
      </View>
      <FlatList data={filter === "todo" ? todo : ready} keyExtractor={c => c.key} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 10 }} refreshing={refreshing} onRefresh={() => { refresh(); web.load(); }}
        ListEmptyComponent={<View style={{ alignItems: "center", paddingTop: 60, gap: 10 }}><Ionicons name="restaurant-outline" size={56} color={colors.border} /><Empty>{filter === "todo" ? tr("Navbat bo'sh. Yangi buyurtma kelsa, telefon tebranadi") : tr("Uzatilishini kutayotgan taom yo'q")}</Empty></View>}
        renderItem={({ item: c }) => {
          const min = minutes(c.since, now), late = c.next && min >= VERY_LATE ? colors.danger : c.next && min >= LATE ? "#B45309" : colors.muted;
          return (
            <View style={[styles.card, { gap: 10, borderLeftWidth: 5, borderLeftColor: BATCH[c.status].color }]}>
              <View style={kit.between}>
                <Text style={{ flex: 1, fontSize: 20, fontWeight: "800", color: colors.text }}>{c.title}</Text>
                <Text style={{ fontWeight: "700", color: late }}>{ago(min)}</Text>
              </View>
              <View style={kit.between}><Text style={[styles.muted, { flex: 1 }]}>{c.note}</Text><Pill {...(c.status === "sent" ? { label: tr("Yangi"), color: BATCH.sent.color } : BATCH[c.status])} /></View>
              <View style={{ gap: 6 }}>
                {c.items.map((i, n) => (
                  <View key={n} style={{ flexDirection: "row", gap: 10 }}>
                    <Text style={{ minWidth: 34, fontSize: 18, fontWeight: "800", color: colors.primaryText }}>{formatNumber(i.quantity)}×</Text>
                    <Text style={{ flex: 1, fontSize: 18, fontWeight: "600", color: colors.text }}>{i.name}</Text>
                  </View>
                ))}
              </View>
              {c.comment ? <View style={{ backgroundColor: "#FEF3C7", borderRadius: 10, padding: 10 }}><Text style={{ color: "#92400E", fontWeight: "600" }}>{c.comment}</Text></View> : null}
              {c.next ? <Button title={c.next === "preparing" ? tr("Boshlash") : tr("Tayyor")} secondary={c.next === "preparing"} loading={busy && working === c.key} onPress={() => move(c)} /> : null}
            </View>
          );
        }} />
    </View>
  );
}

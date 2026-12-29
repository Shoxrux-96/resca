// Bosh sahifalarning umumiy bo'laklari
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Empty, kit, Pill } from "./kit";
import { formatMoney } from "./money";
import { STATUS, type Order } from "./retail";
import { useLoad, useUser } from "./session";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

type Subscription = { state: "none" | "active" | "expiring" | "grace" | "closed" };

export function Notice() {
  const { venueId } = useUser();
  const { data } = useLoad<Subscription>(venueId ? `/api/venues/${venueId}/subscription/status` : null);
  if (data?.state !== "closed") return null;
  return <View style={[styles.card, { borderColor: colors.danger }]}><Text style={styles.error}>{tr("Obuna muddati tugagan, hozir faqat ko'rish mumkin. Ma'lumotlar saqlanadi: to'lov qilinsa, hammasi davom etadi.")}</Text></View>;
}

export function OrderRows({ orders, empty }: { orders: Order[]; empty: string }) {
  if (!orders.length) return <Empty>{empty}</Empty>;
  return orders.slice(0, 8).map(o => (
    <Pressable key={o.id} accessibilityRole="button" onPress={() => router.push("/orders")} style={[styles.card, { padding: 12 }]}>
      <View style={kit.between}><Text style={{ flex: 1, fontWeight: "600", color: colors.text }}>№ {o.id} · {o.name}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(o.totalAmount)}</Text></View>
      <View style={kit.between}><Text numberOfLines={1} style={[styles.muted, { flex: 1 }]}>{o.address || o.items.map(i => i.name).join(", ")}</Text><Pill {...(STATUS[o.status] ?? { label: o.status, color: colors.muted })} /></View>
    </Pressable>
  ));
}

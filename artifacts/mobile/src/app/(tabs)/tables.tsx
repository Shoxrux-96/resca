import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { bookingNow, tableState, type Booking, type Room, type Table, type TableState } from "../../cafe";
import { Empty, Heading, Page, time, Waiting } from "../../kit";
import { exactSum, formatMoney } from "../../money";
import { useLoad, useUser } from "../../session";
import { colors, styles } from "../../ui";
import { useNow, useOpenOrders } from "../../useCafe";
import { tr } from "../../i18n";

const LOOK: Record<TableState, { label: string; color: string; bg: string }> = {
  free: { label: tr("Bo'sh"), color: "#047857", bg: "#ECFDF5" },
  mine: { label: tr("Meniki"), color: colors.primaryText, bg: "#FFECEC" },
  paying: { label: tr("Kassada"), color: "#7E22CE", bg: "#FAF5FF" },
  other: { label: tr("Band"), color: "#475569", bg: "#E2E8F0" },
  booked: { label: tr("Bron"), color: "#1D4ED8", bg: "#EFF6FF" },
};

export default function Tables() {
  const { venueId } = useUser(), now = useNow(), base = `/api/venues/${venueId}`;
  const rooms = useLoad<Room[]>(`${base}/rooms`), tables = useLoad<Table[]>(`${base}/tables`), busy = useLoad<number[]>(`${base}/occupied-tables`), bookings = useLoad<Booking[]>(`${base}/room-bookings`), orders = useOpenOrders();
  const all = [rooms, tables, busy, bookings, orders], error = all.find(x => x.error)?.error ?? "";
  if (!rooms.data || !tables.data || !busy.data || !bookings.data || !orders.data) return <Waiting error={error} onRetry={() => { all.forEach(x => { x.load(); }); }} />;

  const active = tables.data.filter(t => t.isActive).sort((a, b) => a.number - b.number);
  const groups = [...rooms.data.filter(r => r.isActive).map(r => ({ id: r.id as number | null, name: r.name })), { id: null, name: tr("Xonasiz stollar") }]
    .map(r => ({ ...r, tables: active.filter(t => t.roomId === r.id) })).filter(r => r.tables.length);
  return (
    <Page refreshing={tables.refreshing} onRefresh={() => { tables.refresh(); [rooms, busy, bookings, orders].forEach(x => { x.load(); }); }}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {groups.length ? groups.map(room => (
        <View key={room.id ?? 0} style={{ gap: 10 }}>
          <Heading>{room.name}</Heading>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {room.tables.map(t => {
              const state = tableState(t, orders.data!, busy.data!, bookings.data!, now), look = LOOK[state], booking = bookingNow(t, bookings.data!, now);
              const sum = orders.data!.filter(o => o.tableId === t.id);
              const note = sum.length ? formatMoney(exactSum(sum.map(o => o.totalAmount))) : state === "booked" && booking ? tr("{0}, {1} gacha", booking.customerName, time(booking.endAt)) : t.capacity ? tr("{0} kishilik", t.capacity) : "";
              return (
                <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={tr("Stol {0}, {1}", t.number, look.label)} disabled={state === "other" || state === "booked"} onPress={() => router.push({ pathname: "/table", params: { id: t.id, tab: state === "mine" ? "bill" : "menu" } })}
                  style={({ pressed }) => ({ width: "31%", minHeight: 104, borderRadius: 14, borderWidth: 1.5, borderColor: look.color, backgroundColor: look.bg, padding: 10, alignItems: "center", justifyContent: "center", gap: 2, opacity: pressed ? 0.6 : 1 })}>
                  <Text style={{ fontSize: 24, fontWeight: "800", color: look.color }}>{t.number}</Text>
                  {t.name ? <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12 }}>{t.name}</Text> : null}
                  <Text style={{ fontWeight: "700", color: look.color }}>{look.label}</Text>
                  {note ? <Text numberOfLines={2} style={[styles.muted, { fontSize: 12, textAlign: "center" }]}>{note}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      )) : <Empty>{tr("Stollar hali kiritilmagan. Ularni admin saytda qo'shadi")}</Empty>}
    </Page>
  );
}

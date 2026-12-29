// Hisobni boshqa stolga ko'chirish (ofitsiant va kassa)
import { Alert, Pressable, Text, View } from "react-native";

import type { CafeOrder, Room, Table } from "./cafe";
import { Heading, kit, Waiting } from "./kit";
import { useLoad, useSend, useUser } from "./session";
import { Sheet } from "./Sheet";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

export function MoveSheet({ order, onMoved, onClose }: { order: CafeOrder; onMoved: (table: Table) => void; onClose: () => void }) {
  const { venueId } = useUser(), base = `/api/venues/${venueId}`, { send, busy } = useSend();
  const rooms = useLoad<Room[]>(`${base}/rooms`), tables = useLoad<Table[]>(`${base}/tables`), taken = useLoad<number[]>(`${base}/occupied-tables?waiting=true`);
  const move = async (table: Table, merge: boolean) => {
    try { await send(`${base}/open-orders/${order.id}/move`, { tableId: table.id, merge }); onMoved(table); }
    catch (e) { Alert.alert(tr("Ko'chirilmadi"), (e as Error).message); taken.load(); }
  };
  // Band stolda hisoblar birlashadi, shuning uchun alohida so'raladi
  const ask = (table: Table, merge: boolean) => Alert.alert(merge ? tr("{0}-stolda ochiq hisob bor", table.number) : tr("{0}-stolga ko'chirilsinmi?", table.number),
    merge ? tr("Ko'chirilsa, ikkala hisob birlashadi va ularni qayta ajratib bo'lmaydi.") : tr("Hozir {0}-stolda.", order.tableNumber),
    [{ text: tr("Yo'q"), style: "cancel" }, { text: merge ? tr("Birlashtirish") : tr("Ko'chirish"), onPress: () => move(table, merge) }]);
  const error = rooms.error || tables.error || taken.error;
  return (
    <Sheet title={tr("Qaysi stolga ko'chiriladi?")} onClose={() => { if (!busy) onClose(); }}>
      {!rooms.data || !tables.data || !taken.data ? <Waiting error={error} onRetry={() => { rooms.load(); tables.load(); taken.load(); }} /> : rooms.data.filter(r => r.isActive).map(room => {
        const list = tables.data!.filter(t => t.roomId === room.id && t.isActive && t.id !== order.tableId).sort((a, b) => a.number - b.number);
        return list.length ? (
          <View key={room.id} style={{ gap: 8 }}>
            <Heading>{room.name}</Heading>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {list.map(t => {
                const full = taken.data!.includes(t.id);
                return (
                  <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={tr("Stol {0}, {1}", t.number, full ? tr("band") : tr("bo'sh"))} disabled={busy} onPress={() => ask(t, full)}
                    style={({ pressed }) => [styles.card, { width: "31%", padding: 12 }, (pressed || busy) && { opacity: 0.6 }]}>
                    <Text style={kit.bold}>{tr("Stol {0}", t.number)}</Text><Text style={{ color: full ? colors.danger : "#047857", fontWeight: "600" }}>{full ? tr("Band") : tr("Bo'sh")}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null;
      })}
    </Sheet>
  );
}

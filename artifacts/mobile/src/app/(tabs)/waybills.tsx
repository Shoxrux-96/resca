import { useState } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";

import type { SupplierOrder } from "../../accept";
import { Chips, Empty, kit, Pill, Small, Waiting } from "../../kit";
import { formatMoney } from "../../money";
import { NewWaybillSheet } from "../../NewWaybillSheet";
import { ruDate } from "../../print";
import { useLoad, useSend } from "../../session";
import { colors, styles } from "../../ui";
import { savedDoc, WITHDRAWN, type Shop } from "../../waybill";
import { WaybillSheet } from "../../WaybillDoc";
import { tr } from "../../i18n";

const STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: tr("Ko'rib chiqilmoqda"), color: "#B45309" }, received: { label: tr("Qabul qilindi"), color: "#047857" }, cancelled: { label: tr("Qabul qilinmadi"), color: "#B91C1C" },
};
const FILTERS = [["all", tr("Hammasi")], ["pending", tr("Kutilmoqda")], ["received", tr("Qabul qilingan")], ["cancelled", tr("Bekor")]] as const;

export default function Waybills() {
  const { send, busy } = useSend();
  const shops = useLoad<Shop[]>("/api/supplier/shops"), orders = useLoad<SupplierOrder[]>("/api/supplier/waybills");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const error = shops.error || orders.error;
  if (!shops.data || !orders.data) return <Waiting error={error} onRetry={() => { shops.load(); orders.load(); }} />;
  const seen = orders.data.find(o => o.id === viewing), doc = seen && savedDoc(seen);

  const withdraw = (o: SupplierOrder) => Alert.alert(tr("Yuk xati № {0} qaytarib olinsinmi?", o.waybill?.number), tr("Do'kon uni endi qabul qila olmaydi."), [
    { text: tr("Yo'q"), style: "cancel" },
    { text: tr("Qaytarib olish"), style: "destructive", onPress: async () => {
      try { await send(`/api/supplier/waybills/${o.id}/cancel`, {}); } catch (e) { Alert.alert(tr("Bajarilmadi"), (e as Error).message); }
      orders.load();
    } },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12, gap: 10 }}>
        {shops.data.length ? <Small title={tr("Yangi yuk xati")} icon="add" solid onPress={() => setCreating(true)} /> : null}
        <Chips value={filter} options={FILTERS} onChange={setFilter} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <FlatList data={orders.data.filter(o => filter === "all" || o.status === filter)} keyExtractor={o => String(o.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 10 }}
        refreshing={orders.refreshing} onRefresh={() => { orders.refresh(); shops.load(); }}
        ListEmptyComponent={<Empty>{!shops.data.length ? tr("Sizga hozircha birorta do'kon ochiq emas. Do'kon admini bilan bog'laning.") : orders.data.length ? tr("Bunday yuk xati yo'q") : tr("Hali yuk xati yubormagansiz")}</Empty>}
        renderItem={({ item: o }) => {
          const withdrawn = o.status === "cancelled" && o.cancelReason === WITHDRAWN;
          return (
            <View style={[styles.card, { gap: 8 }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Yuk xati № {0}", o.waybill?.number)} onPress={() => setViewing(o.id)} style={{ gap: 6 }}>
                <View style={kit.between}>
                  <Text style={[kit.bold, { flex: 1 }]}>№ {o.waybill?.number} · {o.waybill?.toName}</Text>
                  <Pill {...(withdrawn ? { label: tr("Qaytarib olindi"), color: colors.muted } : STATUS[o.status] ?? STATUS.pending)} />
                </View>
                <View style={kit.between}><Text style={styles.muted}>{tr("{0} · {1} xil mahsulot", o.waybill ? ruDate(o.waybill.docDate) : "", o.items.length)}</Text><Text style={kit.bold}>{formatMoney(o.totalAmount)}</Text></View>
                {o.cancelReason && !withdrawn ? <Text style={styles.muted}>{tr("Sababi: {0}", o.cancelReason)}</Text> : null}
              </Pressable>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Small title={tr("Hujjatni ko'rish")} icon="document-text-outline" onPress={() => setViewing(o.id)} />
                {o.status === "pending" ? <Small title={tr("Qaytarish")} icon="arrow-undo-outline" danger disabled={busy} onPress={() => withdraw(o)} /> : null}
              </View>
            </View>
          );
        }} />
      {doc ? <WaybillSheet doc={doc} onClose={() => setViewing(null)} /> : null}
      {creating ? <NewWaybillSheet shops={shops.data} onClose={() => setCreating(false)} onSent={o => { setCreating(false); orders.setData(list => [o, ...(list ?? []).filter(x => x.id !== o.id)]); setViewing(o.id); }} /> : null}
    </View>
  );
}

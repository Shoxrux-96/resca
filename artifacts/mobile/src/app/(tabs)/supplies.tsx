import { useState } from "react";
import { Alert, FlatList, Text, TextInput, View } from "react-native";

import type { SupplierOrder } from "../../accept";
import { AcceptSheet } from "../../AcceptSheet";
import type { Product } from "../../api";
import { Chips, dayTime, Empty, kit, Pill, Small, Waiting } from "../../kit";
import { formatMoney, formatNumber } from "../../money";
import { useLoad, useSend, useUser } from "../../session";
import { Sheet } from "../../Sheet";
import { Button, colors, styles } from "../../ui";
import { savedDoc } from "../../waybill";
import { WaybillSheet } from "../../WaybillDoc";
import { tr, trv } from "../../i18n";

const FILTERS = [["pending", tr("Kutilmoqda")], ["received", tr("Qabul qilingan")], ["cancelled", tr("Bekor")]] as const;
type Filter = (typeof FILTERS)[number][0];
const COLORS: Record<string, string> = { pending: "#B45309", received: "#047857", cancelled: "#B91C1C" };

export default function Supplies() {
  const { venueId } = useUser();
  const { send, busy } = useSend();
  const orders = useLoad<SupplierOrder[]>("/api/retail/supplier-orders");
  const products = useLoad<Product[]>(`/api/venues/${venueId}/products`);
  const [filter, setFilter] = useState<Filter>("pending");
  const [accepting, setAccepting] = useState<SupplierOrder | null>(null);
  const [cancelling, setCancelling] = useState<SupplierOrder | null>(null);
  const [viewing, setViewing] = useState<SupplierOrder | null>(null);
  const [reason, setReason] = useState("");
  const error = orders.error || products.error;
  const reload = () => { orders.load(); products.load(); };
  if (!orders.data || !products.data) return <Waiting error={error} onRetry={reload} />;

  const change = async (o: SupplierOrder, status: "received" | "cancelled") => {
    try {
      await send(`/api/retail/supplier-orders/${o.id}/status`, { status, ...(status === "cancelled" && { reason: reason.trim() || null }) }, "PATCH");
      setCancelling(null);
    } catch (e) {
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
    }
    reload();
  };
  const accept = (o: SupplierOrder) => {
    if (o.fromSupplier) { setAccepting(o); return; }
    Alert.alert(tr("Yuk qabul qilinsinmi?"), tr("{0} xil mahsulot omborga kiradi. Ortga qaytarib bo'lmaydi.", o.items.length), [{ text: tr("Ortga"), style: "cancel" }, { text: tr("Qabul qilish"), onPress: () => change(o, "received") }]);
  };

  const doc = viewing && savedDoc(viewing);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12, gap: 8 }}>
        <Chips value={filter} options={FILTERS} onChange={setFilter} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <FlatList data={orders.data.filter(o => o.status === filter)} keyExtractor={o => String(o.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 10 }}
        refreshing={orders.refreshing} onRefresh={orders.refresh} ListEmptyComponent={<Empty>{filter === "pending" ? tr("Kutayotgan yuk yo'q") : tr("Yuk yo'q")}</Empty>}
        renderItem={({ item: o }) => (
          <View style={[styles.card, { gap: 8 }]}>
            <View style={kit.between}>
              <Text style={{ flex: 1, fontWeight: "700", fontSize: 16, color: colors.text }}>{o.supplierName ?? tr("Ta'minotchi yo'q")}</Text>
              <Pill label={FILTERS.find(f => f[0] === o.status)?.[1] ?? o.status} color={COLORS[o.status] ?? colors.muted} />
            </View>
            <Text style={styles.muted}>{dayTime(o.createdAt)}{o.waybill ? ` ${tr("· yuk xati № {0}", o.waybill.number)}` : ""}{o.fromSupplier ? ` ${tr("· ta'minotchi yubordi")}` : ""}</Text>
            {o.items.map(i => <Text key={i.id} style={{ color: colors.text }}>• {i.productName} — {formatNumber(i.quantity)} {trv(i.unit)}</Text>)}
            <Text style={kit.bold}>{formatMoney(o.totalAmount)}</Text>
            {o.cancelReason ? <Text style={styles.muted}>{tr("Sababi: {0}", o.cancelReason)}</Text> : null}
            {o.waybill ? <Small title={tr("Yuk xatini ko'rish")} icon="document-text-outline" onPress={() => setViewing(o)} /> : null}
            {o.status === "pending" ? (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Small title={o.fromSupplier ? tr("Ko'rib chiqish") : tr("Qabul qilish")} solid disabled={busy} onPress={() => accept(o)} />
                <Small title={o.fromSupplier ? tr("Rad etish") : tr("Bekor qilish")} danger disabled={busy} onPress={() => { setReason(""); setCancelling(o); }} />
              </View>
            ) : null}
          </View>
        )} />
      {doc ? <WaybillSheet doc={doc} onClose={() => setViewing(null)} /> : null}
      {accepting ? <AcceptSheet order={accepting} orders={orders.data} products={products.data} onClose={() => setAccepting(null)} onDone={() => { setAccepting(null); reload(); Alert.alert(tr("Qabul qilindi"), tr("Mahsulotlar omborga kiritildi")); }} /> : null}
      {cancelling ? (
        <Sheet title={tr("Yukni qabul qilmaslik")} onClose={() => { if (!busy) setCancelling(null); }} footer={<Button title={tr("Ha, bekor qilinsin")} loading={busy} onPress={() => change(cancelling, "cancelled")} />}>
          <Text style={{ color: colors.text }}>{tr("{0}, {1}. Ortga qaytarib bo'lmaydi.", cancelling.supplierName, formatMoney(cancelling.totalAmount))}</Text>
          <TextInput accessibilityLabel={tr("Sababi")} placeholder={tr("Sababi (ixtiyoriy)")} placeholderTextColor={colors.muted} value={reason} onChangeText={setReason} maxLength={500} style={styles.input} />
        </Sheet>
      ) : null}
    </View>
  );
}

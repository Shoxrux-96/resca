import { useState } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";

import { call, Chips, dayTime, Empty, kit, openMap, Pill, SearchBox, Small, Waiting } from "../../kit";
import { formatMoney } from "../../money";
import { NewOrderSheet } from "../../NewOrderSheet";
import { OrderSheet } from "../../OrderSheet";
import { ACTION, METHODS, nextStatuses, STATUS, type Method, type Order } from "../../retail";
import { isCafe } from "../../roles";
import { useSend, useUser } from "../../session";
import { Sheet } from "../../Sheet";
import { ShopLink } from "../../ShopLink";
import { Button, colors, styles } from "../../ui";
import { isOpen, useOrders } from "../../useOrders";
import { tr } from "../../i18n";

const FILTERS = [["open", tr("Ochiq")], ["delivered", tr("Topshirilgan")], ["cancelled", tr("Bekor")]] as const;
type Filter = (typeof FILTERS)[number][0];
type Kind = "all" | "delivery" | "pickup";

export default function Orders() {
  const { role } = useUser();
  const { send, busy } = useSend();
  const { data, error, load, refresh, refreshing, off, path } = useOrders();
  const [filter, setFilter] = useState<Filter>("open");
  const [kind, setKind] = useState<Kind>("all");
  const [search, setSearch] = useState("");
  const [paying, setPaying] = useState<Order | null>(null);
  const [method, setMethod] = useState<Method>("cash");
  const [viewing, setViewing] = useState<number | null>(null); // cheki ochiq turgan buyurtma
  const [creating, setCreating] = useState(false);
  if (!data) return <Waiting error={error} onRetry={load} />;

  const q = search.trim().toLowerCase();
  const inFilter = data.filter(o => (filter === "open" ? isOpen(o) : o.status === filter)), ofKind = (k: Kind) => inFilter.filter(o => k === "all" || (o.deliveryType === "delivery") === (k === "delivery"));
  const shown = ofKind(kind).filter(o => (!q || `${o.id} ${o.name} ${o.phone ?? ""} ${o.address ?? ""}`.toLowerCase().includes(q)));

  const seen = data.find(o => o.id === viewing), canWrite = role === "shop_admin" || role === "shop_kassir";

  const change = async (o: Order, status: string, paymentType?: Method) => {
    try {
      await send(path(o.id), { status, ...(paymentType && { paymentType }) }, "PATCH");
      await load();
      setPaying(null);
    } catch (e) {
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
      load();
    }
  };
  const press = (o: Order, status: string) => {
    if (status === "delivered") { setMethod("cash"); setViewing(null); setPaying(o); return; } // avval pul qanday olingani so'raladi
    if (status !== "cancelled") { change(o, status); return; }
    Alert.alert(tr("Buyurtma bekor qilinsinmi?"), tr("{0}, № {1}. Uni qayta tiklab bo'lmaydi.", o.name, o.id), [{ text: tr("Yo'q"), style: "cancel" }, { text: tr("Ha, bekor qilish"), style: "destructive", onPress: () => change(o, status) }]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <SearchBox value={search} onChange={setSearch} placeholder={tr("Ism, telefon yoki raqam")} />
          {canWrite ? <Small title={tr("Yozish")} icon="add" solid onPress={() => setCreating(true)} /> : null}
        </View>
        <Chips value={filter} options={FILTERS} onChange={setFilter} />
        {off ? null : <Chips value={kind} options={[["all", tr("Barchasi ({0})", inFilter.length)], ["delivery", tr("Yetkazish ({0})", ofKind("delivery").length)], ["pickup", tr("Olib ketish ({0})", ofKind("pickup").length)]] as const} onChange={setKind} />}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <FlatList data={shown} keyExtractor={o => String(o.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 10 }} refreshing={refreshing} onRefresh={refresh}
        ListHeaderComponent={canWrite || role === "admin" || role === "kassir" ? <ShopLink /> : undefined}
        ListEmptyComponent={<Empty>{off ? (role === "admin" ? tr("Onlayn buyurtma qabul qilish o'chirilgan. Yuqoridagi tugmani yoqing, shundan keyin mijozlar buyurtma bera oladi") : tr("Onlayn buyurtma qabul qilish o'chirilgan. Uni admin yoqadi")) : tr("Buyurtma yo'q")}</Empty>}
        renderItem={({ item: o }) => (
          <View style={[styles.card, { gap: 8 }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Buyurtma № {0} cheki", o.id)} onPress={() => setViewing(o.id)} style={({ pressed }) => [{ gap: 6 }, pressed && { opacity: 0.6 }]}>
              <View style={kit.between}>
                <Text style={{ flex: 1, fontWeight: "700", fontSize: 16, color: colors.text }}>№ {o.id} · {o.name}</Text>
                <Pill {...(STATUS[o.status] ?? { label: o.status, color: colors.muted })} />
              </View>
              <Text style={styles.muted}>{dayTime(o.createdAt)} · {o.deliveryType === "delivery" ? o.address || tr("Yetkazib berish") : tr("O'zi olib ketadi")}{o.courierName ? ` · ${o.courierName}` : ""}</Text>
              <View style={kit.between}><Text style={styles.muted}>{isCafe(role) ? tr("{0} xil taom", o.items.length) : tr("{0} xil mahsulot", o.items.length)}{o.isNew ? ` ${tr("· yangi mijoz")}` : ""}</Text><Text style={kit.bold}>{formatMoney(o.totalAmount)}</Text></View>
            </Pressable>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Small title={tr("Chek")} icon="receipt-outline" onPress={() => setViewing(o.id)} />
              {o.phone ? <Small title={o.phone} icon="call-outline" onPress={() => call(o.phone!)} /> : null}
              {o.latitude != null && o.longitude != null ? <Small title={tr("Xarita")} icon="location-outline" onPress={() => openMap(o.latitude!, o.longitude!)} /> : null}
            </View>
            {nextStatuses(o, role).length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {nextStatuses(o, role).map((s, i) => <Small key={s} title={ACTION[s]} solid={i === 0} danger={s === "cancelled"} disabled={busy} onPress={() => press(o, s)} />)}
              </View>
            ) : null}
          </View>
        )} />
      {seen ? <OrderSheet order={seen} busy={busy} onStatus={s => press(seen, s)} onClose={() => setViewing(null)} /> : null}
      {creating ? <NewOrderSheet onClose={() => setCreating(false)} onCreated={o => { setCreating(false); load().then(() => setViewing(o.id)); }} /> : null}
      {paying ? (
        <Sheet title={tr("Topshirish: № {0}", paying.id)} onClose={() => { if (!busy) setPaying(null); }}
          footer={<Button title={tr("Pul olindi, topshirildi")} loading={busy} onPress={() => change(paying, "delivered", method)} />}>
          <Text style={styles.muted}>{tr("{0} qancha to'laydi", paying.name)}</Text>
          <Text style={{ fontSize: 28, fontWeight: "700", color: colors.text }}>{formatMoney(paying.totalAmount)}</Text>
          <Text style={kit.heading}>{tr("Pul qanday olindi?")}</Text>
          <Chips value={method} options={METHODS} onChange={setMethod} />
          <Text style={styles.muted}>{isCafe(role) ? tr("Tasdiqlansa savdo yoziladi va pul sizning hisobingizga qo'shiladi.") : tr("Tasdiqlansa savdo yoziladi va mahsulotlar qoldiqdan ayiriladi.")}</Text>
        </Sheet>
      ) : null}
    </View>
  );
}

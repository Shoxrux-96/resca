// Ofitsiant: bitta stolning menyusi va hisobi
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { Product } from "../api";
import { BATCH, batches, drafts, type CafeOrder, type Table } from "../cafe";
import { Chips, Empty, Heading, kit, Pill, Small, Waiting } from "../kit";
import { Menu, useCart } from "../Menu";
import { exactSum, formatMoney, formatNumber } from "../money";
import { MoveSheet } from "../MoveSheet";
import { useLoad, useSend, useUser } from "../session";
import { Button, colors, styles } from "../ui";
import { useOpenOrders } from "../useCafe";
import { ReadyBatch } from "../WaiterHome";
import { tr } from "../i18n";

export default function TableScreen() {
  const params = useLocalSearchParams<{ id: string; tab?: string }>(), id = Number(params.id);
  const { venueId } = useUser(), base = `/api/venues/${venueId}`, { send, busy } = useSend();
  const tables = useLoad<Table[]>(`${base}/tables`), menu = useLoad<Product[]>(`${base}/products`), orders = useOpenOrders();
  const rooms = useLoad<{ id: number; name: string }[]>(`${base}/rooms`), settings = useLoad<{ waiterCancelOrder: boolean }>(`${base}/settings`);
  const [tab, setTab] = useState<"menu" | "bill">(params.tab === "bill" ? "bill" : "menu");
  const [note, setNote] = useState("");
  const [moving, setMoving] = useState<CafeOrder | null>(null);
  const dishes = useMemo(() => (menu.data ?? []).filter(p => p.isAvailable !== false), [menu.data]);
  const cart = useCart(dishes);
  const all = [tables, menu, orders, rooms, settings], error = all.find(x => x.error)?.error ?? "";
  const reload = () => { all.forEach(x => { x.load(); }); };
  const table = tables.data?.find(t => t.id === id);
  if (!table || !menu.data || !orders.data || !rooms.data || !settings.data) return <Waiting error={error || (tables.data && !table ? tr("Bu stol topilmadi") : "")} onRetry={reload} />;

  const roomName = rooms.data.find(r => r.id === table.roomId)?.name ?? null;
  const mine = orders.data.filter(o => o.tableId === id), open = mine.filter(o => !o.waiterClosed), closed = mine.filter(o => o.waiterClosed);
  const service = exactSum(open.map(o => o.serviceAmount));
  const rounds = batches(open), unsent = drafts(open), current = open[0];
  const failed = (e: unknown) => { Alert.alert(tr("Bajarilmadi"), (e as Error).message); reload(); };

  const order = async () => {
    const body = { items: cart.items, notes: note.trim() || null, sendToKitchen: true };
    try {
      if (current) await send(`${base}/open-orders/${current.id}/items`, body);
      else await send(`${base}/open-orders`, { ...body, tableId: id, tableNumber: table.number, roomId: table.roomId, roomName });
      cart.clear();
      setNote("");
      setTab("bill");
      orders.load();
    } catch (e) { failed(e); }
  };
  const sendDrafts = async () => {
    try {
      for (const o of open.filter(x => drafts([x]).length)) await send(`${base}/open-orders/${o.id}/send-batch`, {});
      orders.load();
    } catch (e) { failed(e); }
  };
  const close = () => {
    const left = rounds.filter(b => b.status !== "served").length;
    const warn = [unsent.length ? tr("{0} xil taom oshxonaga yuborilmagan.", unsent.length) : "", left ? tr("{0} ta tur hali uzatilmagan.", left) : ""].filter(Boolean).join(" ");
    Alert.alert(tr("Hisob kassaga topshirilsinmi?"), tr("{0}Jami {1}. Shundan keyin bu hisobga taom qo'shib bo'lmaydi.", warn ? `${warn}\n\n` : "", formatMoney(exactSum(open.map(o => o.totalAmount)))), [
      { text: tr("Yo'q"), style: "cancel" },
      { text: tr("Topshirish"), onPress: async () => { try { await send(`${base}/open-orders/${current.id}/waiter-close`, undefined, "PATCH"); router.back(); } catch (e) { failed(e); } } },
    ]);
  };
  const cancel = (o: CafeOrder) => Alert.alert(tr("Buyurtma bekor qilinsinmi?"), tr("№ {0}, {1}. Uni qayta tiklab bo'lmaydi.", o.id, formatMoney(o.totalAmount)), [
    { text: tr("Yo'q"), style: "cancel" },
    { text: tr("Ha, bekor qilish"), style: "destructive", onPress: async () => { try { await send(`${base}/open-orders/${o.id}`, undefined, "DELETE"); orders.load(); } catch (e) { failed(e); } } },
  ]);

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: tr("Stol {0}{1}", table.number, roomName ? ` · ${roomName}` : "") }} />
      <View style={{ padding: 12, paddingBottom: tab === "menu" ? 0 : 12, gap: 10 }}>
        <Chips value={tab} options={[["menu", tr("Menyu")], ["bill", tr("Hisob{0}", mine.length ? ` (${formatMoney(exactSum(mine.map(o => o.totalAmount)))})` : "")]]} onChange={setTab} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      {tab === "menu" ? (
        <Menu dishes={dishes} cart={cart} footer={
          <>
            <TextInput accessibilityLabel={tr("Oshpazga izoh")} placeholder={tr("Oshpazga izoh (ixtiyoriy)")} placeholderTextColor={colors.muted} style={styles.input} value={note} onChangeText={setNote} maxLength={200} />
            <Button title={tr("Oshxonaga yuborish")} loading={busy} onPress={order} />
          </>
        } />
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 10 }}>
            {!mine.length ? <Empty>{tr("Bu stolda hali buyurtma yo'q")}</Empty> : null}
            {rounds.filter(b => b.status === "ready").map(b => <ReadyBatch key={b.key} batch={b} onServed={orders.load} />)}
            {unsent.length ? (
              <View style={[styles.card, { gap: 8 }]}>
                <View style={kit.between}><Text style={kit.bold}>{tr("Saqlangan")}</Text><Pill {...BATCH.draft} /></View>
                {unsent.map(i => <Text key={i.id} style={{ color: colors.text }}>{formatNumber(i.quantity)}× {i.productName}</Text>)}
                <Small title={tr("Oshxonaga yuborish")} icon="send-outline" solid disabled={busy} onPress={sendDrafts} />
              </View>
            ) : null}
            {rounds.filter(b => b.status !== "ready").map(b => (
              <View key={b.key} style={[styles.card, { gap: 6 }]}>
                <View style={kit.between}><Text style={kit.bold}>{tr("{0}-tur", b.number)}</Text><Pill {...BATCH[b.status]} /></View>
                {b.items.map(i => <View key={i.id} style={kit.between}><Text style={{ flex: 1, color: colors.text }}>{formatNumber(i.quantity)}× {i.productName}</Text><Text style={styles.muted}>{formatMoney(i.total)}</Text></View>)}
              </View>
            ))}
            {current ? <Small title={tr("Stolni almashtirish")} icon="swap-horizontal-outline" disabled={busy} onPress={() => setMoving(current)} /> : null}
            {settings.data.waiterCancelOrder ? open.filter(o => o.items.every(i => i.itemStatus === "draft" || i.itemStatus === "sent")).map(o => <Small key={o.id} title={tr("№ {0} buyurtmani bekor qilish", o.id)} icon="close-circle-outline" danger disabled={busy} onPress={() => cancel(o)} />) : null}
            {closed.length ? <Heading>{tr("Kassada to'lovni kutmoqda")}</Heading> : null}
            {closed.map(o => (
              <View key={o.id} style={[styles.card, { gap: 6 }]}>
                <View style={kit.between}><Text style={kit.bold}>№ {o.id}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(o.totalAmount)}</Text></View>
                <Text style={styles.muted}>{o.items.map(i => `${formatNumber(i.quantity)}× ${i.productName}`).join(", ")}</Text>
              </View>
            ))}
          </ScrollView>
          <View style={{ padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
            {service !== "0" ? <View style={kit.between}><Text style={styles.muted}>{tr("Shundan xizmat haqi")}</Text><Text style={styles.muted}>{formatMoney(service)}</Text></View> : null}
            {open.length ? <View style={kit.between}><Text style={kit.bold}>{tr("Jami")}</Text><Text style={{ fontSize: 22, fontWeight: "800", color: colors.text }}>{formatMoney(exactSum(open.map(o => o.totalAmount)))}</Text></View> : null}
            <Button title={tr("Taom qo'shish")} secondary onPress={() => setTab("menu")} />
            {open.length ? <Button title={tr("Hisobni kassaga topshirish")} loading={busy} onPress={close} /> : null}
          </View>
        </>
      )}
      {moving ? <MoveSheet order={moving} onClose={() => { setMoving(null); orders.load(); }} onMoved={t => { setMoving(null); router.replace({ pathname: "/table", params: { id: t.id, tab: "bill" } }); }} /> : null}
    </SafeAreaView>
  );
}

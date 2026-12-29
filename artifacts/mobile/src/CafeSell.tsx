// Kafe kassiri: stolsiz sotuv. Pulini darrov olish yoki avval oshxonaga berish mumkin
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";

import type { Product } from "./api";
import { asSale, type PaidOrder } from "./cafe";
import { PaySheet } from "./CafePay";
import { Waiting } from "./kit";
import { Menu, useCart } from "./Menu";
import { roundTiyin } from "./money";
import { ReceiptSheet } from "./ReceiptSheet";
import type { Sale } from "./retail";
import { useLoad, useSend, useUser } from "./session";
import { Button, colors, styles } from "./ui";
import { tr } from "./i18n";

export function CafeSell() {
  const { venueId, name, phone } = useUser(), base = `/api/venues/${venueId}`, { send, busy } = useSend();
  const { data, error, load } = useLoad<Product[]>(`${base}/products`);
  const dishes = useMemo(() => (data ?? []).filter(p => p.isAvailable !== false), [data]);
  const cart = useCart(dishes);
  const [note, setNote] = useState("");
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<{ sale: Sale; change: number } | null>(null);
  if (!data) return <Waiting error={error} onRetry={load} />;

  const order = { items: cart.items, notes: note.trim() || null };
  const clear = () => { cart.clear(); setNote(""); setPaying(false); };
  const cook = async () => {
    try {
      await send(`${base}/open-orders`, { ...order, sendToKitchen: true });
      clear();
      Alert.alert(tr("Oshxonaga yuborildi"), tr("Hisobi \"Asosiy\" sahifadagi to'lov kutayotganlar ro'yxatida turadi."), [{ text: tr("Yana sotish"), style: "cancel" }, { text: tr("Ro'yxatni ochish"), onPress: () => router.push("/") }]);
    } catch (e) {
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {error ? <Text style={[styles.error, { padding: 12 }]}>{error}</Text> : null}
      <Menu dishes={dishes} cart={cart} footer={
        <>
          <TextInput accessibilityLabel={tr("Izoh")} placeholder={tr("Izoh: mijoz ismi, tuzsiz... (ixtiyoriy)")} placeholderTextColor={colors.muted} style={styles.input} value={note} onChangeText={setNote} maxLength={200} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Button title={tr("Oshxonaga berish")} secondary loading={busy} onPress={cook} /></View>
            <View style={{ flex: 1 }}><Button title={tr("Pulini olish")} loading={busy} onPress={() => setPaying(true)} /></View>
          </View>
        </>
      } />
      {paying ? (
        <PaySheet<PaidOrder> title={tr("To'lov")} total={Number(cart.sum)} path={`${base}/orders`} extra={order} lines={cart.picked.map(p => ({ name: p.name, quantity: cart.count(p), total: roundTiyin(p.price * cart.count(p)) }))}
          warn={tr("Bu sotuv oshxonaga ko'rinmaydi. Taom pishirilishi kerak bo'lsa, ortga qaytib “Oshxonaga berish”ni bosing.")} onClose={() => setPaying(false)}
          onPaid={(o, paid, change) => { clear(); setDone({ sale: asSale({ ...o, paymentSplit: paid.paymentSplit, cashierName: name || phone || "" }), change }); }} />
      ) : null}
      {done ? <ReceiptSheet sale={done.sale} change={done.change} title={tr("Sotildi")} done={tr("Yangi savdo")} onClose={() => setDone(null)} /> : null}
    </View>
  );
}

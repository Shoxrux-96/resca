// Telefonda aytilgan buyurtmani admin yoki kassir yozib oladi: saytdagi "Buyurtma yozish" oynasi
import { useRef, useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";

import type { Product } from "./api";
import { Combo } from "./Combo";
import { Chips, Heading, IconButton, kit } from "./kit";
import { formatMoney } from "./money";
import { canPack, draftOrder, orderBody, orderProblem, orderRow, orderTotal, rowTotal, rowUnit, setPack, type OrderForm, type OrderRow } from "./order-form";
import { OrderReceipt } from "./OrderSheet";
import type { Order } from "./retail";
import { useLoad, useSend, useUser } from "./session";
import { Sheet } from "./Sheet";
import { stockText } from "./stock";
import { Button, colors, styles } from "./ui";
import { tr, trv } from "./i18n";

type Customer = { id: number; name: string; phone: string | null; address: string | null };
const local = (phone: string | null) => (phone ?? "").replace(/\D/g, "").slice(-9);

export function NewOrderSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (o: Order) => void }) {
  const { venueId, venueName } = useUser();
  const { send, busy } = useSend();
  const products = useLoad<Product[]>(`/api/venues/${venueId}/products`), customers = useLoad<Customer[]>(`/api/venues/${venueId}/customers`);
  const [f, setF] = useState<OrderForm>({ name: "", phone: "", address: "", notes: "", delivery: "delivery", rows: [] });
  const key = useRef(1);
  const set = (patch: Partial<OrderForm>) => setF(x => ({ ...x, ...patch }));
  const setRow = (k: number, change: (r: OrderRow) => OrderRow) => setF(x => ({ ...x, rows: x.rows.map(r => (r.key === k ? change(r) : r)) }));
  const problem = orderProblem(f), error = products.error || customers.error;

  // Eski mijoz raqami terilsa, bo'sh turgan ismi va manzili o'zi to'ladi
  const typePhone = (text: string) => {
    const digits = text.replace(/\D/g, ""), phone = (digits.length > 9 && digits.startsWith("998") ? digits.slice(3) : digits).slice(0, 9);
    const c = phone.length === 9 ? customers.data?.find(x => local(x.phone) === phone) : undefined;
    set({ phone, ...(c && { name: f.name.trim() ? f.name : c.name, address: f.address.trim() ? f.address : c.address ?? "" }) });
  };
  const close = () => {
    if (busy) return;
    if (!f.name.trim() && !f.phone && !f.rows.length) { onClose(); return; }
    Alert.alert(tr("Buyurtma saqlanmagan"), tr("Baribir yopilsinmi?"), [{ text: tr("Yo'q"), style: "cancel" }, { text: tr("Yopish"), style: "destructive", onPress: onClose }]);
  };
  const save = async (status: "accepted" | "ready") => {
    if (problem) { Alert.alert(tr("To'ldirilmagan"), problem); return; }
    try {
      onCreated(await send<Order>("/api/retail/customer-orders", orderBody(f, status))); // chek ochiladi, bu tasdiq o'rnida
    } catch (e) {
      Alert.alert(tr("Saqlanmadi"), (e as Error).message);
    }
  };
  const input = (label: string, value: string, onChange: (v: string) => void, extra: object = {}) => (
    <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={colors.muted} value={value} onChangeText={onChange} maxLength={300} style={styles.input} {...extra} />
  );

  return (
    <Sheet title={tr("Buyurtma yozish")} onClose={close} footer={
      <>
        <View style={kit.between}><Text style={[styles.muted, { flex: 1 }]}>{problem ?? tr("Hammasi to'ldirildi")}</Text><Text style={kit.bold}>{formatMoney(orderTotal(f.rows))}</Text></View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button title={tr("Saqlash")} secondary loading={busy} onPress={() => save("accepted")} /></View>
          <View style={{ flex: 1.4 }}><Button title={tr("Tayyor qilib saqlash")} loading={busy} onPress={() => save("ready")} /></View>
        </View>
      </>
    }>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Heading>{tr("Mijoz")}</Heading>
      <Combo label={tr("Mijoz ismi")} value={f.name} placeholder={tr("Ismi: yozing yoki tanlang")} empty={tr("Ismni yozing")} onText={name => set({ name: name.slice(0, 100) })}
        options={(customers.data ?? []).map(c => ({ key: String(c.id), label: c.name, hint: c.phone ?? undefined, item: c }))}
        onPick={c => set({ name: c.name, ...(c.phone && { phone: local(c.phone) }), ...(c.address && { address: c.address }) })} />
      <View style={[styles.input, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
        <Text style={{ fontSize: 16, color: colors.muted }}>+998</Text>
        <TextInput accessibilityLabel={tr("Telefon raqami")} placeholder="90 123 45 67" placeholderTextColor={colors.muted} keyboardType="phone-pad" value={f.phone} onChangeText={typePhone} style={{ flex: 1, fontSize: 16, color: colors.text }} />
      </View>
      <Chips value={f.delivery} options={[["delivery", tr("Yetkazib berish")], ["pickup", tr("O'zi olib ketadi")]]} onChange={delivery => set({ delivery })} />
      {f.delivery === "delivery" ? input(tr("Manzili: ko'cha, uy, mo'ljal"), f.address, address => set({ address })) : null}
      {input(tr("Izoh (ixtiyoriy)"), f.notes, notes => set({ notes }))}

      <Heading>{tr("Mahsulotlar")}</Heading>
      {f.rows.map(r => {
        const p = r.product!;
        return (
          <View key={r.key} style={[styles.card, { padding: 12, gap: 8 }]}>
            <View style={kit.between}>
              <View style={{ flex: 1 }}><Text style={{ fontWeight: "700", color: colors.text }}>{p.name}</Text><Text style={styles.muted}>{tr("omborda {0}", stockText(p))}</Text></View>
              <IconButton icon="trash-outline" label={tr("{0}: olib tashlash", p.name)} color={colors.danger} onPress={() => setF(x => ({ ...x, rows: x.rows.filter(y => y.key !== r.key) }))} />
            </View>
            {canPack(p) ? <Chips value={r.byPack ? "pack" : "unit"} options={[["unit", trv(p.unit || "dona")], ["pack", `${trv(p.packUnit)} (${p.packSize} ${trv(p.unit)})`]]} onChange={v => setRow(r.key, x => setPack(x, v === "pack"))} /> : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1, gap: 4 }}><Text style={styles.muted}>{tr("Miqdori, {0}", trv(rowUnit(r)))}</Text>
                <TextInput accessibilityLabel={tr("{0} miqdori", p.name)} keyboardType={p.isScale ? "decimal-pad" : "number-pad"} maxLength={9} value={r.quantity} onChangeText={v => setRow(r.key, x => ({ ...x, quantity: v.replace(/[^\d.,]/g, "") }))} style={styles.input} /></View>
              <View style={{ flex: 1.3, gap: 4 }}><Text style={styles.muted}>{tr("Narxi, so'm")}</Text>
                <TextInput accessibilityLabel={tr("{0} narxi", p.name)} keyboardType="decimal-pad" maxLength={13} value={r.price} onChangeText={v => setRow(r.key, x => ({ ...x, price: v.replace(/[^\d.,]/g, "") }))} style={styles.input} /></View>
            </View>
            <Text style={[kit.bold, { textAlign: "right" }]}>{formatMoney(rowTotal(r))}</Text>
          </View>
        );
      })}
      <Combo label={tr("Mahsulot qo'shish")} value="" placeholder={tr("+ Mahsulot qo'shish")} empty={tr("Bunday mahsulot topilmadi")}
        options={(products.data ?? []).filter(p => p.isAvailable !== false).map(p => ({ key: String(p.id), label: p.name, find: p.barcode ?? "", hint: `${formatMoney(p.price)} · ${(p.stock ?? 1) > 0 ? stockText(p) : tr("tugagan")}`, item: p }))}
        onPick={p => setF(x => ({ ...x, rows: [...x.rows, orderRow(key.current++, p)] }))} />

      <Heading>{tr("Buyurtma cheki")}</Heading>
      <OrderReceipt order={draftOrder(f)} shop={venueName ?? tr("Do'kon")} />
    </Sheet>
  );
}

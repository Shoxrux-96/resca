// Ta'minotchi do'konga yuk xati yozadi: pastda hujjatning o'zi to'lib boradi
import { useRef, useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";

import type { SupplierOrder } from "./accept";
import { Combo } from "./Combo";
import { DateField } from "./DateField";
import { Heading, IconButton, isoDay, kit, Small } from "./kit";
import { formatMoney } from "./money";
import { Select } from "./Select";
import { useLoad, useSend, useUser } from "./session";
import { Sheet } from "./Sheet";
import { Button, colors, styles } from "./ui";
import {
  changeUnit, draftDoc, emptyRow, isEmpty, mixedUnit, pickGoods, rowProblem, rowTotal, sameGoods, typeName, unitsFor, waybillBody, waybillProblem, type Goods, type Shop, type WaybillRow,
} from "./waybill";
import { WaybillDoc } from "./WaybillDoc";
import { tr, trv } from "./i18n";

export function NewWaybillSheet({ shops, onClose, onSent }: { shops: Shop[]; onClose: () => void; onSent: (o: SupplierOrder) => void }) {
  const user = useUser(), { send, busy } = useSend();
  const [shop, setShop] = useState<Shop | null>(shops.length === 1 ? shops[0] : null);
  const [date, setDate] = useState(isoDay(new Date()));
  const [by, setBy] = useState(user.name ?? "");
  const [rows, setRows] = useState<WaybillRow[]>([emptyRow(0)]);
  const key = useRef(1);
  const goods = useLoad<Goods[]>(shop ? `/api/supplier/goods?venueId=${shop.venueId}` : null);
  const problem = waybillProblem(rows, shop, date), doc = draftDoc(rows, shop, date, by);
  const setRow = (k: number, change: (r: WaybillRow) => WaybillRow) => setRows(rs => rs.map(r => (r.key === k ? change(r) : r)));

  const close = () => {
    if (busy) return;
    if (rows.every(isEmpty)) { onClose(); return; }
    Alert.alert(tr("Yuk xati yuborilmagan"), tr("Baribir yopilsinmi?"), [{ text: tr("Yo'q"), style: "cancel" }, { text: tr("Yopish"), style: "destructive", onPress: onClose }]);
  };
  const post = async () => {
    try {
      onSent(await send<SupplierOrder>(`/api/supplier/venues/${shop!.venueId}/waybills`, waybillBody(rows, date, by)));
    } catch (e) {
      Alert.alert(tr("Yuborilmadi"), (e as Error).message);
    }
  };
  const submit = () => {
    if (problem) { Alert.alert(tr("To'ldirilmagan"), problem); return; }
    const odd = rows.flatMap(r => { const other = mixedUnit(r); return other ? [tr("{0}: {1} {2} × {3} — bu 1 {4} narxiga o'xshaydi", r.name, r.quantity, trv(r.unit), r.price, other)] : []; });
    Alert.alert(odd.length ? tr("Birligini tekshiring") : tr("Yuk xati yuborilsinmi?"), odd.length ? tr("{0}\nBaribir yuborilsinmi?", odd.join("\n")) : tr("{0}, {1} xil mahsulot, {2}", shop!.name, doc.items.length, formatMoney(doc.total)),
      [{ text: tr("Ortga"), style: "cancel" }, { text: tr("Yuborish"), onPress: post }]);
  };
  // Do'kon almashsa mahsulotlar ro'yxati ham boshqa: eski do'kon mahsulotiga bog'lanish uziladi, yozilgani qoladi
  const pickShop = (s: Shop) => { if (s.venueId !== shop?.venueId) { setShop(s); setRows(rs => rs.map(r => ({ ...r, goods: null }))); } };

  return (
    <Sheet title={tr("Yangi yuk xati")} onClose={close} footer={
      <>
        <View style={kit.between}><Text style={[styles.muted, { flex: 1 }]}>{problem ?? tr("Yuborishga tayyor")}</Text><Text style={kit.bold}>{formatMoney(doc.total)}</Text></View>
        <Button title={tr("Do'konga yuborish")} loading={busy} onPress={submit} />
      </>
    }>
      <Heading>{tr("Kimga")}</Heading>
      <Combo label={tr("Korxona")} value={shop?.name ?? ""} placeholder={tr("Korxonani tanlang")} empty={tr("Bunday do'kon topilmadi")} options={shops.map(s => ({ key: String(s.venueId), label: s.name, hint: [s.address, s.phone].filter(Boolean).join(" · ") || undefined, item: s }))} onPick={pickShop} />
      <Heading>{tr("Sana")}</Heading>
      <DateField label={tr("Yuk xati sanasi")} value={date} onChange={setDate} />
      <Heading>{tr("Mahsulotlar")}</Heading>
      {goods.error ? <Text style={styles.error}>{goods.error}</Text> : null}
      {rows.map((r, i) => {
        const wrong = isEmpty(r) ? null : rowProblem(rows, i), other = mixedUnit(r);
        const taken = rows.filter(x => x.key !== r.key).flatMap(x => x.goods ?? []);
        return (
          <View key={r.key} style={[styles.card, { padding: 12, gap: 8 }]}>
            <View style={kit.between}>
              <Text style={kit.bold}>{tr("{0}-qator", i + 1)}</Text>
              {rows.length > 1 || !isEmpty(r) ? <IconButton icon="trash-outline" label={tr("{0}-qatorni o'chirish", i + 1)} color={colors.danger} onPress={() => setRows(rs => { const left = rs.filter(x => x.key !== r.key); return left.length ? left : [emptyRow(key.current++)]; })} /> : null}
            </View>
            {shop ? (
              <Combo label={tr("{0}-qator nomi", i + 1)} value={r.name} placeholder={tr("Mahsulot nomi")} empty={tr("Ro'yxatda yo'q: nomini yozib qo'shing")} onText={t => setRow(r.key, x => typeName(x, t, goods.data ?? []))}
                options={(goods.data ?? []).flatMap((g, k) => (taken.some(x => sameGoods(x, g)) ? [] : [{ key: String(k), label: g.name, find: g.barcode ?? "", hint: [trv(g.unit), g.inShop ? null : tr("avval yuborgansiz"), g.sent[0] && tr("oxirgi narxingiz {0}", formatMoney(g.sent[0].unitPrice))].filter(Boolean).join(" · "), item: g }]))}
                onPick={g => setRow(r.key, x => pickGoods(x, g))} />
            ) : <Text style={styles.muted}>{tr("Avval korxonani tanlang: uning mahsulotlari ro'yxati chiqadi")}</Text>}
            {r.name ? (
              <>
                <Select label={tr("Birligi")} value={r.unit} options={unitsFor(r.goods)} onChange={u => setRow(r.key, x => changeUnit(x, u))} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <TextInput accessibilityLabel={tr("{0}-qator soni", i + 1)} placeholder={tr("Soni")} placeholderTextColor={colors.muted} keyboardType="decimal-pad" maxLength={12} value={r.quantity} onChangeText={v => setRow(r.key, x => ({ ...x, quantity: v.replace(/[^\d.,]/g, "") }))} style={[styles.input, { flex: 1 }]} />
                  <TextInput accessibilityLabel={tr("{0}-qator narxi", i + 1)} placeholder={tr("1 {0} narxi", trv(r.unit || "birlik"))} placeholderTextColor={colors.muted} keyboardType="decimal-pad" maxLength={13} value={r.price} onChangeText={v => setRow(r.key, x => ({ ...x, price: v.replace(/[^\d.,]/g, "") }))} style={[styles.input, { flex: 1.4 }]} />
                </View>
                {other ? <Text style={styles.error}>{tr("Bu 1 {0} narxi emasmi?", other)}</Text> : null}
                <View style={kit.between}><Text style={[styles.muted, { flex: 1 }]}>{wrong ?? ""}</Text><Text style={kit.bold}>{formatMoney(rowTotal(r))}</Text></View>
              </>
            ) : null}
          </View>
        );
      })}
      {rows.length < 200 ? <Small title={tr("Qator qo'shish")} icon="add" onPress={() => setRows(rs => [...rs, emptyRow(key.current++)])} /> : null}
      <Heading>{tr("Berdim (kim topshiradi)")}</Heading>
      <TextInput accessibilityLabel={tr("Berdim")} value={by} onChangeText={setBy} maxLength={200} style={styles.input} />
      <Heading>{tr("Hujjat ko'rinishi")}</Heading>
      <WaybillDoc doc={doc} />
    </Sheet>
  );
}

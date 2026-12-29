// Kassa: to'lov kutayotgan va zalda ochiq turgan hisoblar
import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";

import { ago, asSale, BATCH, bills, everything, minutes, pick, place, weighed, type Bill, type CafeItem, type CafeOrder, type Selection } from "./cafe";
import { PaySheet } from "./CafePay";
import { Empty, Heading, IconButton, kit, Pill, Small } from "./kit";
import { formatMoney, formatNumber } from "./money";
import { MoveSheet } from "./MoveSheet";
import { ReceiptSheet } from "./ReceiptSheet";
import type { Sale } from "./retail";
import { useLoad, useSend, useUser } from "./session";
import { Sheet } from "./Sheet";
import { Button, colors, styles } from "./ui";
import { useNow } from "./useCafe";
import { tr } from "./i18n";

const note = (b: Bill) => [b.orders[0].waiterName ?? tr("Kassa"), b.orders.length > 1 ? tr("{0} ta buyurtma", b.orders.length) : b.orders[0].tableId ? `№ ${b.orders[0].id}` : b.orders[0].notes].filter(Boolean).join(" · ");
const cooking = (b: Bill, chosen = everything(b)) => b.orders.flatMap(o => o.items).filter(i => chosen[i.id] && (i.itemStatus === "sent" || i.itemStatus === "preparing"));

function BillRow({ bill: b, onPress }: { bill: Bill; onPress: () => void }) {
  const now = useNow(), left = cooking(b).length, items = b.orders.flatMap(o => o.items);
  return (
    <Pressable accessibilityRole="button" accessibilityHint={tr("Hisobni ochadi")} onPress={onPress} style={({ pressed }) => [styles.card, { padding: 14 }, b.closed && { borderColor: colors.primary }, pressed && { opacity: 0.7 }]}>
      <View style={kit.between}><Text style={[kit.bold, { flex: 1 }]}>{place(b.orders[0])}</Text><Text style={{ fontSize: 18, fontWeight: "800", color: colors.text }}>{formatMoney(b.total)}</Text></View>
      <Text numberOfLines={1} style={styles.muted}>{items.map(i => `${formatNumber(i.quantity)}× ${i.productName}`).join(", ") || tr("Taom yo'q")}</Text>
      <View style={kit.between}><Text style={[styles.muted, { flex: 1 }]}>{note(b)} · {ago(minutes(b.orders[0].createdAt, now))}</Text>{left ? <Pill label={tr("Oshxonada")} color={BATCH.preparing.color} /> : null}</View>
    </Pressable>
  );
}

type Paying = { bill: Bill; selection: Selection; /** Hisobning bir qismi to'lansa */ parts: boolean; warn: boolean };

function BillSheet({ bill: b, onPay, onMove, onChanged, onClose }: { bill: Bill; onPay: (p: Paying) => void; onMove: () => void; onChanged: () => void; onClose: () => void }) {
  const { venueId, role } = useUser(), base = `/api/venues/${venueId}`, { send, busy } = useSend();
  const allowed = useLoad<{ kassirCancelReceipt: boolean }>(`${base}/settings`).data?.kassirCancelReceipt, canCancel = role === "admin" || !!allowed;
  const [splitting, setSplitting] = useState(false);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const full = everything(b); // hisob boshqa qurilmada o'zgarsa, tanlangani boridan oshib ketmasin
  const chosen = splitting ? Object.fromEntries(Object.entries(picked).map(([id, n]) => [id, Math.min(n, full[Number(id)] ?? 0)])) : full;
  const now = pick(b, chosen), parts = splitting && Object.entries(full).some(([id, n]) => (chosen[Number(id)] ?? 0) !== n);
  const step = (i: CafeItem, by: number) => setPicked({ ...picked, [i.id]: weighed(i.quantity) ? (by > 0 ? i.quantity : 0) : Math.max(0, Math.min(i.quantity, (chosen[i.id] ?? 0) + by)) });
  const drop = (title: string, text: string, path: string, body?: object) => Alert.alert(title, text, [
    { text: tr("Yo'q"), style: "cancel" },
    { text: tr("Ha, bekor qilish"), style: "destructive", onPress: async () => { try { await send(path, body, "DELETE"); } catch (e) { Alert.alert(tr("Bajarilmadi"), (e as Error).message); } onChanged(); } },
  ]);
  const cancel = (o: CafeOrder) => drop(tr("Buyurtma bekor qilinsinmi?"), tr("№ {0}, {1}. Uni qayta tiklab bo'lmaydi.", o.id, formatMoney(o.totalAmount)), `${base}/open-orders/${o.id}`);
  // Oxirgi taom olib tashlansa, bo'sh hisob qolmasin: buyurtmaning o'zi bekor qilinadi
  const storno = (o: CafeOrder, i: CafeItem) => (o.items.length === 1 && (weighed(i.quantity) || i.quantity <= 1) ? cancel(o)
    : weighed(i.quantity) ? drop(tr("Hisobdan olib tashlansinmi?"), `${i.productName} (${formatNumber(i.quantity)}), ${formatMoney(i.total)}`, `${base}/open-orders/${o.id}/items/${i.id}`, { quantity: i.quantity })
    : drop(tr("Hisobdan olib tashlansinmi?"), tr("1 ta {0}, {1}", i.productName, formatMoney(i.total / i.quantity)), `${base}/open-orders/${o.id}/items/${i.id}`, { quantity: 1 }));
  return (
    <Sheet title={place(b.orders[0])} onClose={onClose} footer={
      <>
        {now.service ? <View style={kit.between}><Text style={styles.muted}>{tr("Shundan xizmat haqi")}</Text><Text style={styles.muted}>{formatMoney(now.service)}</Text></View> : null}
        <View style={kit.between}><Text style={kit.bold}>{parts ? tr("Hozir to'lanadi") : tr("Jami")}</Text><Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>{formatMoney(now.total)}</Text></View>
        {parts ? <View style={kit.between}><Text style={styles.muted}>{tr("Butun hisob")}</Text><Text style={styles.muted}>{formatMoney(b.total)}</Text></View> : null}
        {b.closed && !now.lines.length ? <Text style={[styles.muted, { textAlign: "center", paddingVertical: 12 }]}>{tr("Hozir to'lanadigan taomlarni belgilang")}</Text>
          : b.closed ? <Button title={tr("To'lovni olish")} loading={busy} onPress={() => onPay({ bill: b, selection: now, parts, warn: cooking(b, chosen).length > 0 })} /> : <Text style={[styles.muted, { textAlign: "center", paddingVertical: 12 }]}>{tr("Hisobni afitsiant kassaga topshirgach to'lov olinadi")}</Text>}
      </>
    }>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {b.closed ? <Small title={tr("Bo'lib to'lash")} icon="git-branch-outline" solid={splitting} onPress={() => { setSplitting(!splitting); setPicked({}); }} /> : null}
        {b.orders[0].tableId ? <Small title={tr("Stolni almashtirish")} icon="swap-horizontal-outline" disabled={busy} onPress={onMove} /> : null}
      </View>
      {splitting ? <Text style={styles.muted}>{tr("Hozir to'lanadigan taomlarni belgilang. Qolgani ochiq turadi.")}</Text> : null}
      {b.orders.map(o => (
        <View key={o.id} style={[styles.card, { padding: 14, gap: 8 }]}>
          <View style={kit.between}><Text style={kit.bold}>{tr("Buyurtma № {0}", o.id)}</Text><Text style={styles.muted}>{o.waiterName ?? tr("Kassa")}</Text></View>
          {o.notes ? <Text style={{ color: "#92400E" }}>{o.notes}</Text> : null}
          {o.items.map(i => (
            <View key={i.id} style={kit.between}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "600" }}>{formatNumber(i.quantity)}× {i.productName}</Text>
                <Text style={[styles.muted, { fontSize: 12 }]}>{BATCH[i.itemStatus]?.label ?? i.itemStatus}</Text>
              </View>
              <Text style={{ color: colors.text }}>{formatMoney(i.total)}</Text>
              {splitting ? (
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <IconButton icon="remove-circle-outline" label={tr("{0}: kamaytirish", i.productName)} disabled={!chosen[i.id]} onPress={() => step(i, -1)} />
                  <Text style={[kit.bold, { minWidth: 22, textAlign: "center" }]}>{formatNumber(chosen[i.id] ?? 0)}</Text>
                  <IconButton icon="add-circle-outline" label={tr("{0}: ko'paytirish", i.productName)} disabled={(chosen[i.id] ?? 0) >= i.quantity} onPress={() => step(i, 1)} />
                </View>
              ) : canCancel ? <IconButton icon="remove-circle-outline" label={tr("{0}: bittasini olib tashlash", i.productName)} color={colors.danger} disabled={busy} onPress={() => storno(o, i)} /> : null}
            </View>
          ))}
          {canCancel && !splitting ? <Small title={tr("Buyurtmani bekor qilish")} icon="close-circle-outline" danger disabled={busy} onPress={() => cancel(o)} /> : null}
        </View>
      ))}
    </Sheet>
  );
}

export function Bills({ orders, reload }: { orders: CafeOrder[]; reload: () => void }) {
  const { venueId, name, phone } = useUser();
  const [viewing, setViewing] = useState<string | null>(null);
  const [moving, setMoving] = useState<CafeOrder | null>(null);
  const [paying, setPaying] = useState<Paying | null>(null); // nusxasi: to'lov paytida hisob ro'yxatdan chiqsa ham oyna yopilib qolmaydi
  const [done, setDone] = useState<{ sale: Sale; change: number } | null>(null);
  const all = bills(orders), waiting = all.filter(b => b.closed), open = all.filter(b => !b.closed), seen = all.find(b => b.key === viewing);
  const row = (b: Bill) => <BillRow key={b.key} bill={b} onPress={() => setViewing(b.key)} />;
  const first = paying?.bill.orders[0], cut = paying?.selection;
  return (
    <>
      <Heading>{tr("To'lov kutmoqda ({0})", waiting.length)}</Heading>
      {waiting.length ? waiting.map(row) : <Empty>{tr("To'lov kutayotgan hisob yo'q")}</Empty>}
      <Heading>{tr("Zalda ochiq ({0})", open.length)}</Heading>
      {open.length ? open.map(row) : <Empty>{tr("Ochiq hisob yo'q")}</Empty>}
      {seen && !paying && !moving ? <BillSheet key={seen.key} bill={seen} onChanged={reload} onClose={() => setViewing(null)} onPay={setPaying} onMove={() => setMoving(seen.orders[0])} /> : null}
      {moving ? <MoveSheet order={moving} onClose={() => { setMoving(null); reload(); }} onMoved={t => { setViewing(`t${t.id}-${moving.waiterClosed}`); setMoving(null); reload(); }} /> : null}
      {paying && first && cut ? (
        <PaySheet<{ id: number }> title={tr("To'lov: {0}", place(first))} total={cut.total} service={cut.service} path={`/api/venues/${venueId}/open-orders/${first.id}/pay`} 
          extra={paying.parts ? { parts: cut.lines.map(l => ({ itemId: l.itemId, quantity: l.quantity })) } : first.tableId ? { tableId: first.tableId } : undefined}
          lines={cut.lines} warn={paying.warn ? tr("Oshxonada hali tayyor bo'lmagan taom bor. To'lov olinsa, u oshpaz ro'yxatidan chiqadi.") : undefined}
          onClose={() => { setPaying(null); reload(); }}
          onPaid={(answer, paid, change) => {
            setDone({ change, sale: asSale({ ...paid, id: answer.id, venueId: venueId!, cashierId: null, cashierName: name || phone || "", totalAmount: cut.total, serviceAmount: cut.service, status: "completed", source: "pos", notes: null, createdAt: new Date().toISOString(), items: cut.lines.map(l => ({ ...l, productName: l.name })) }, place(first)) });
            setPaying(null);
            if (!paying.parts) setViewing(null); // qolgani uchun hisob ochiq turadi
            reload();
          }} />
      ) : null}
      {done ? <ReceiptSheet sale={done.sale} change={done.change} title={tr("To'landi")} onClose={() => setDone(null)} /> : null}
    </>
  );
}

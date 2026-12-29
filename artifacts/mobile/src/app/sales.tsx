import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";

import { asSale, paidOnly, type PaidOrder } from "../cafe";
import { DateField } from "../DateField";
import { Chips, Empty, isoDay, kit, Page, Pair, Pill, Small, time, Waiting } from "../kit";
import { formatMoney, formatNumber } from "../money";
import { checkNumber, leftToReturn, moneyOf, PAY, type Collections, type Sale } from "../retail";
import { ReceiptSheet } from "../ReceiptSheet";
import { ReturnSheet } from "../ReturnSheet";
import { isCafe } from "../roles";
import { useLoad, useSession, useUser } from "../session";
import { StaffMoneyList } from "../StaffMoney";
import { colors, styles } from "../ui";
import { tr } from "../i18n";

const TABS = [["staff", tr("Hodimlar")], ["checks", tr("Cheklar")], ["debts", tr("Qarz undiruvi")]] as const;
type Tab = (typeof TABS)[number][0];

/** Kim, kimdan, qachon va qanday to'lov bilan qarz undirgani. */
function Debts({ data }: { data: Collections }) {
  const [who, setWho] = useState("all");
  const rows = data.payments.filter(p => who === "all" || String(p.userId) === who);
  const collected = data.collectors.filter(c => who === "all" || String(c.userId) === who);
  if (!data.payments.length) return <Empty>{tr("Bu kunda qarz undirilmagan")}</Empty>;
  return (
    <>
      <Chips value={who} options={[["all", tr("Hammasi")], ...data.collectors.map(c => [String(c.userId), c.userName || tr("Noma'lum")] as const)]} onChange={setWho} />
      <View style={[styles.card, { padding: 14 }]}>
        <Text style={kit.bold}>{tr("Undirilgan qarz")}</Text>
        {(t => <><Pair label={tr("Naqd")} value={t.cash} /><Pair label={tr("Karta")} value={t.card} /><Pair label={tr("O'tkazma")} value={t.transfer} /><Pair label={tr("Jami")} value={t.total} bold /></>)(moneyOf([], collected).collected)}
      </View>
      {rows.map(p => (
        <View key={p.id} style={[styles.card, { padding: 12 }]}>
          <View style={kit.between}><Text style={{ flex: 1, fontWeight: "700", color: colors.text }}>{p.customerName}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(p.amount)}</Text></View>
          <Text style={styles.muted}>{[time(p.createdAt), PAY[p.method] ?? p.method, tr("undirdi: {0}", p.userName || tr("Noma'lum"))].join(" · ")}</Text>
        </View>
      ))}
    </>
  );
}

/** Cheklar: kafeda ro'yxat taomlarsiz keladi, chek ochilganda taomlari olinadi. */
export default function Sales() {
  const { venueId, id: userId, role } = useUser(), cafe = isCafe(role), { api } = useSession();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(TABS.find(t => t[0] === params.tab)?.[0] ?? "checks");
  const [day, setDay] = useState(isoDay(new Date()));
  const debts = useLoad<Collections>(`/api/venues/${venueId}/debt-payments?start=${day}&end=${day}`);
  const shop = useLoad<Sale[]>(cafe ? null : `/api/venues/${venueId}/retail/sales?day=${day}`), paid = useLoad<PaidOrder[]>(cafe ? `/api/venues/${venueId}/orders?dateFrom=${day}&dateTo=${day}` : null);
  const { error, load, refresh, refreshing } = cafe ? paid : shop, data = cafe ? paid.data && paidOnly(paid.data) : shop.data;
  const [open, setOpen] = useState<number | null>(null);
  const [returning, setReturning] = useState<Sale | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const show = (s: Sale) => { api<PaidOrder>(`/api/venues/${venueId}/orders/${s.id}`).then(o => setReceipt(asSale(o)), (e: Error) => Alert.alert(tr("Chek ochilmadi"), e.message)); };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12, gap: 10 }}>
        <Chips value={tab} options={TABS} onChange={setTab} />
        <DateField label={tr("Kun")} value={day} onChange={d => setDay(d || isoDay(new Date()))} />
      </View>
      {!data || (tab !== "checks" && !debts.data) ? <Waiting error={error || debts.error} onRetry={() => { load(); debts.load(); }} /> : tab !== "checks" ? (
        <Page refreshing={refreshing} onRefresh={() => { refresh(); debts.load(); }}>
          {error || debts.error ? <Text style={styles.error}>{error || debts.error}</Text> : null}
          {tab === "debts" ? <Debts key={day} data={debts.data!} /> : <StaffMoneyList key={day} expanded sales={data} collectors={debts.data!.collectors} userId={userId} />}
        </Page>
      ) : (
        <FlatList data={data} keyExtractor={s => String(s.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 8 }} refreshing={refreshing} onRefresh={refresh}
          ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined} ListEmptyComponent={<Empty>{tr("Bu kunda sotuv yo'q")}</Empty>}
          renderItem={({ item: s }) => (
            <View style={[styles.card, { padding: 12 }]}>
              <Pressable accessibilityRole="button" onPress={() => (cafe ? show(s) : setOpen(open === s.id ? null : s.id))} style={{ gap: 4 }}>
                <View style={kit.between}>
                  <Text style={{ fontWeight: "700", color: colors.text }}>{checkNumber(s.id)} · {time(s.createdAt)}</Text>
                  <Text style={{ fontWeight: "700", fontSize: 16, color: s.returnOf ? colors.danger : colors.text }}>{formatMoney(s.totalAmount)}</Text>
                </View>
                <View style={kit.between}>
                  <Text numberOfLines={1} style={[styles.muted, { flex: 1 }]}>{[PAY[s.paymentType] ?? s.paymentType, s.customerName || s.debtCustomerName, s.cashierName].filter(Boolean).join(" · ")}</Text>
                  {s.returnOf ? <Pill label={tr("Vozvrat")} color={colors.danger} /> : s.debtAmount > 0 ? <Pill label={tr("Qarz")} color="#B45309" /> : null}
                </View>
              </Pressable>
              {open === s.id ? (
                <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, marginTop: 4 }}>
                  {s.items.map(i => (
                    <View key={i.id} style={kit.between}>
                      <Text style={{ flex: 1, color: colors.text }}>{i.productName} × {formatNumber(i.quantity)}{i.returnedQuantity > 0 ? ` ${tr("({0} qaytgan)", formatNumber(i.returnedQuantity))}` : ""}</Text>
                      <Text style={{ color: colors.text }}>{formatMoney(i.total)}</Text>
                    </View>
                  ))}
                  {s.discountAmount > 0 ? <Pair label={s.promoCode ? tr("Chegirma ({0})", s.promoCode) : tr("Chegirma")} value={-s.discountAmount} /> : null}
                  {s.debtAmount ? <Pair label={tr("Qarz")} value={s.debtAmount} /> : null}
                  {s.returnOf ? <Text style={styles.muted}>{tr("Asl chek {0}{1}", checkNumber(s.returnOf), s.notes ? tr(". Sababi: {0}", s.notes) : "")}</Text>
                    : s.items.some(i => leftToReturn(i) > 0) ? <Small title={tr("Vozvrat qilish")} icon="arrow-undo-outline" onPress={() => setReturning(s)} /> : null}
                  <Small title={tr("Chekni ko'rish")} icon="receipt-outline" onPress={() => setReceipt(s)} />
                </View>
              ) : null}
            </View>
          )} />
      )}
      {receipt ? <ReceiptSheet sale={receipt} onClose={() => setReceipt(null)} /> : null}
      {returning ? <ReturnSheet sale={returning} onClose={() => setReturning(null)} onDone={() => { setReturning(null); setOpen(null); load(); }} /> : null}
    </View>
  );
}

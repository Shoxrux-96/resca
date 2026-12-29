// Kafe kassiri, dastavkachisi va adminining bosh sahifasi
import { router } from "expo-router";
import { Text, View } from "react-native";

import { bills, paidOnly, type CafeWork, type PaidOrder } from "./cafe";
import { Bills } from "./CafeBills";
import { Notice, OrderRows } from "./HomeParts";
import { Empty, Heading, isoDay, kit, Page, Small, Stat, Stats, Waiting } from "./kit";
import { exactSum, formatMoney, formatNumber } from "./money";
import type { FinanceSummary } from "./reports";
import { cashierDay, type Collections } from "./retail";
import { useLoad, useUser } from "./session";
import { StaffMoneyList } from "./StaffMoney";
import { colors, styles } from "./ui";
import { useOpenOrders } from "./useCafe";
import { isOpen, useOrders } from "./useOrders";
import { tr } from "./i18n";

const useToday = () => {
  const { venueId } = useUser(), day = isoDay(new Date());
  return { day, paid: useLoad<PaidOrder[]>(`/api/venues/${venueId}/orders?dateFrom=${day}&dateTo=${day}`), debts: useLoad<Collections>(`/api/venues/${venueId}/debt-payments?start=${day}&end=${day}`) };
};
const Links = () => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
    <Small title={tr("Bugungi sotuvlar")} icon="list-outline" onPress={() => router.push("/sales")} />
    <Small title={tr("Mijozlar va qarz")} icon="people-outline" onPress={() => router.push("/debts")} />
  </View>
);

export function CafeCashier() {
  const { id } = useUser(), { paid, debts } = useToday(), orders = useOpenOrders(), online = useOrders();
  const all = [paid, debts, orders, online], error = all.find(x => x.error)?.error ?? "", reload = () => { all.forEach(x => { x.load(); }); };
  if (!paid.data || !debts.data || !orders.data || !online.data) return <Waiting error={error} onRetry={reload} />;
  const mine = cashierDay(paidOnly(paid.data), debts.data.collectors, id), web = online.data.filter(isOpen);
  return (
    <Page refreshing={paid.refreshing} onRefresh={() => { paid.refresh(); debts.load(); orders.load(); online.load(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Stats>
        <Stat label={tr("Bugungi savdom")} value={formatMoney(mine.sold.total)} note={tr("{0} ta to'lov", mine.count)} />
        <Stat label={tr("Naqd tushgan pul")} value={formatMoney(mine.received.cash)} note={tr("savdo va undirilgan qarz")} />
        <Stat label={tr("Karta va o'tkazma")} value={formatMoney(exactSum([mine.received.card, mine.received.transfer]))} note={tr("karta {0}, o'tkazma {1}", formatMoney(mine.received.card), formatMoney(mine.received.transfer))} />
        <Stat label={tr("Qarzga berganim")} value={formatMoney(mine.sold.debt)} note={tr("undirganim: {0}", formatMoney(mine.collected.total))} />
      </Stats>
      <Small title={tr("Sotish")} icon="cart-outline" solid onPress={() => router.push("/sell")} />
      <Bills orders={orders.data} reload={reload} />
      {online.off ? null : <><Heading>{tr("Onlayn buyurtmalar ({0})", web.length)}</Heading><OrderRows orders={web} empty={tr("Kutayotgan onlayn buyurtma yo'q")} /></>}
      <Heading>{tr("Kassa")}</Heading>
      <Links />
    </Page>
  );
}

export function CafeAdmin() {
  const { id, venueId } = useUser(), base = `/api/venues/${venueId}`, { day, paid, debts } = useToday(), orders = useOpenOrders(), online = useOrders();
  const money = useLoad<FinanceSummary>(`${base}/finance/summary?period=day`), owed = useLoad<{ totalDebt: number; unpaidDebtCount: number }>(`${base}/summary`);
  const low = useLoad<{ id: number; name: string; unit: string; quantity: number }[]>(`${base}/inventory/alerts`);
  const all = [paid, debts, orders, online, money, owed, low], error = all.find(x => x.error)?.error ?? "", reload = () => { all.forEach(x => { x.load(); }); };
  if (!paid.data || !debts.data || !orders.data || !online.data || !money.data || !owed.data || !low.data) return <Waiting error={error} onRetry={reload} />;
  const sales = paidOnly(paid.data), web = online.data.filter(isOpen), open = bills(orders.data);
  return (
    <Page refreshing={paid.refreshing} onRefresh={() => { paid.refresh(); reload(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Heading>{tr("Bugun, {0}", day.split("-").reverse().join("."))}</Heading>
      <Stats>
        <Stat label={tr("Daromad")} value={formatMoney(money.data.totalRevenueExact)} note={tr("{0} ta sotuv", sales.length)} />
        <Stat label={tr("Xarajatlar")} value={formatMoney(money.data.totalExpensesExact)} note={tr("sof foyda: {0}", formatMoney(money.data.netProfitExact))} />
        <Stat label={tr("Ochiq hisoblar")} value={formatMoney(exactSum(open.map(b => b.total)))} note={tr("{0} ta, shundan {1} tasi kassada", open.length, open.filter(b => b.closed).length)} />
        <Stat label={tr("Mijozlar qarzi")} value={formatMoney(owed.data.totalDebt)} note={tr("{0} ta qarz", owed.data.unpaidDebtCount)} />
      </Stats>
      <Small title={tr("Daromad va xarajat grafiklari")} icon="stats-chart-outline" solid onPress={() => router.push("/analytics")} />
      <Links />
      <Bills orders={orders.data} reload={reload} />
      {online.off ? null : <><Heading>{tr("Onlayn buyurtmalar ({0})", web.length)}</Heading><OrderRows orders={web} empty={tr("Kutayotgan onlayn buyurtma yo'q")} /></>}
      <Heading>{tr("Bugungi savdo va qarz undiruvi")}</Heading>
      <StaffMoneyList sales={sales} collectors={debts.data.collectors} userId={id} />
      <Heading>{tr("Omborda kam qolgan ({0})", low.data.length)}</Heading>
      {low.data.length ? low.data.map(i => (
        <View key={i.id} style={[styles.card, kit.between, { padding: 12 }]}><Text style={{ flex: 1, color: colors.text }}>{i.name}</Text><Text style={{ fontWeight: "700", color: i.quantity <= 0 ? colors.danger : "#B45309" }}>{i.quantity <= 0 ? tr("Tugagan") : `${formatNumber(i.quantity)} ${i.unit}`}</Text></View>
      )) : <Empty>{tr("Hamma masalliq yetarli")}</Empty>}
    </Page>
  );
}

export function CafeCourier() {
  const { venueId } = useUser(), day = isoDay(new Date());
  const work = useLoad<CafeWork>(`/api/venues/${venueId}/my-work?start=${day}&end=${day}`), orders = useOrders(), error = work.error || orders.error;
  if (!work.data || !orders.data) return <Waiting error={error} onRetry={() => { work.load(); orders.load(); }} />;
  const by = (...status: string[]) => orders.data!.filter(o => status.includes(o.status)), sum = (kind: string) => formatMoney(work.data!.byPayment[kind] ?? 0);
  const ready = by("ready"), going = by("delivering"), waiting = by("new", "accepted", "preparing");
  return (
    <Page refreshing={orders.refreshing} onRefresh={() => { orders.refresh(); work.load(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {orders.off ? <View style={styles.card}><Text style={{ color: colors.text }}>{tr("Onlayn buyurtma qabul qilish o'chirilgan. Uni admin yoqadi.")}</Text></View> : null}
      <Stats>
        <Stat label={tr("Olib ketishga tayyor")} value={tr("{0} ta", ready.length)} note={tr("oshxonada kutmoqda")} />
        <Stat label={tr("Yo'lda")} value={tr("{0} ta", going.length)} note={tr("siz olgan buyurtmalar")} />
        <Stat label={tr("Bugun topshirganim")} value={tr("{0} ta", work.data.orders)} note={formatMoney(work.data.total)} />
        <Stat label={tr("Naqd olgan pulim")} value={sum("cash")} note={tr("karta {0}, o'tkazma {1}", sum("card"), sum("transfer"))} />
      </Stats>
      <Heading>{tr("Yo'ldagi buyurtmalarim")}</Heading><OrderRows orders={going} empty={tr("Yo'lda buyurtma yo'q")} />
      <Heading>{tr("Olib ketishga tayyor")}</Heading><OrderRows orders={ready} empty={tr("Tayyor buyurtma yo'q")} />
      <Heading>{tr("Yangi va tayyorlanayotgan")}</Heading><OrderRows orders={waiting} empty={tr("Yangi buyurtma yo'q")} />
    </Page>
  );
}

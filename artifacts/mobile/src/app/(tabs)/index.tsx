import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { Product } from "../../api";
import type { SupplierOrder } from "../../accept";
import { Empty, Heading, isoDay, kit, Page, Small, Stat, Stats, time, Waiting } from "../../kit";
import { CafeAdmin, CafeCashier, CafeCourier } from "../../CafeHome";
import { Kitchen } from "../../Kitchen";
import { Notice, OrderRows } from "../../HomeParts";
import { exactSum, formatMoney } from "../../money";
import { ReceiptSheet } from "../../ReceiptSheet";
import { stockReport, thisMonth, type Overview, type ProfitReport } from "../../reports";
import { Card, MissingCost, ProfitChart } from "../../ReportViews";
import { cashierDay, checkNumber, dayText, PAY, stockAttention, type Collections, type MyWork, type Order, type Sale } from "../../retail";
import { canSee, ROLE_NAMES, scans } from "../../roles";
import { useLoad, useUser } from "../../session";
import { SupplierHome } from "../../SupplierHome";
import { StaffMoneyList } from "../../StaffMoney";
import { LOW_STOCK_LIMIT, stockText } from "../../stock";
import { colors, styles } from "../../ui";
import { WaiterHome } from "../../WaiterHome";
import { tr } from "../../i18n";

function StockRows({ products }: { products: Product[] }) {
  const { low, expiring } = stockAttention(products);
  const row = (p: Product, text: string, bad: boolean) => (
    <View key={p.id} style={[styles.card, kit.between, { padding: 12 }]}><Text style={{ flex: 1, color: colors.text }}>{p.name}</Text><Text style={{ fontWeight: "700", color: bad ? colors.danger : "#B45309" }}>{text}</Text></View>
  );
  return (
    <>
      <Heading>{tr("Kam qolgan va tugagan ({0})", low.length)}</Heading>
      {low.length ? low.slice(0, 8).map(p => row(p, (p.stock ?? 0) <= 0 ? tr("Tugagan") : stockText(p), (p.stock ?? 0) <= 0)) : <Empty>{tr("Hamma mahsulot yetarli")}</Empty>}
      <Heading>{tr("Muddati yaqin va o'tgan ({0})", expiring.length)}</Heading>
      {expiring.length ? expiring.slice(0, 8).map(p => row(p, dayText(p.left), p.left < 0)) : <Empty>{tr("Muddati yaqin mahsulot yo'q")}</Empty>}
    </>
  );
}

function StockStats({ products }: { products: Product[] }) {
  const s = stockAttention(products);
  return (
    <>
      <Stat label={tr("Kam qolgan va tugagan")} value={tr("{0} ta", s.low.length)} note={tr("qoldig'i {0} va undan kam", LOW_STOCK_LIMIT)} tone={s.low.length ? "warn" : undefined} />
      <Stat label={tr("Muddati o'tgan")} value={tr("{0} ta", s.expired)} note={tr("7 kun ichida: {0} ta", s.expiring.length - s.expired)} tone={s.expired ? "bad" : undefined} />
    </>
  );
}

function Cashier() {
  const user = useUser(), day = isoDay(new Date());
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const sales = useLoad<Sale[]>(`/api/venues/${user.venueId}/retail/sales?day=${day}`);
  const debts = useLoad<Collections>(`/api/venues/${user.venueId}/debt-payments?start=${day}&end=${day}`);
  const orders = useLoad<Order[]>("/api/retail/customer-orders");
  const all = [sales, debts, orders], error = all.find(x => x.error)?.error ?? "";
  const reload = () => { all.forEach(x => { x.load(); }); };
  if (!sales.data || !debts.data || !orders.data) return <Waiting error={error} onRetry={reload} />;
  const mine = cashierDay(sales.data, debts.data.collectors, user.id);
  const waiting = orders.data.filter(o => !["delivered", "cancelled"].includes(o.status));
  return (
    <Page refreshing={sales.refreshing} onRefresh={() => { sales.refresh(); debts.load(); orders.load(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Stats>
        <Stat label={tr("Bugungi savdom")} value={formatMoney(mine.sold.total)} note={tr("{0} ta sotuv{1}", mine.count, mine.returned !== "0" ? tr(", vozvrat {0}", formatMoney(mine.returned)) : "")} />
        <Stat label={tr("Naqd tushgan pul")} value={formatMoney(mine.received.cash)} note={tr("savdo va undirilgan qarz")} />
        <Stat label={tr("Karta va o'tkazma")} value={formatMoney(exactSum([mine.received.card, mine.received.transfer]))} note={tr("karta {0}, o'tkazma {1}", formatMoney(mine.received.card), formatMoney(mine.received.transfer))} />
        <Stat label={tr("Qarzga berganim")} value={formatMoney(mine.sold.debt)} note={tr("undirganim: {0}", formatMoney(mine.collected.total))} />
      </Stats>
      <Small title={tr("Sotish")} icon="cart-outline" solid onPress={() => router.push("/sell")} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Small title={tr("Bugungi sotuvlar")} icon="list-outline" onPress={() => router.push("/sales")} />
        <Small title={tr("Mijozlar va qarz")} icon="people-outline" onPress={() => router.push("/debts")} />
      </View>
      <Heading>{tr("Kutayotgan buyurtmalar ({0})", waiting.length)}</Heading>
      <OrderRows orders={waiting} empty={tr("Kutayotgan buyurtma yo'q")} />
      <Heading>{tr("Bugungi savdo va qarz undiruvi")}</Heading>
      <StaffMoneyList sales={sales.data} collectors={debts.data.collectors} userId={user.id} />
      <Heading>{tr("Oxirgi sotuvlarim")}</Heading>
      {mine.sales.length ? mine.sales.slice(0, 5).map(s => (
        <Pressable key={s.id} accessibilityRole="button" accessibilityHint={tr("Chekni ochadi")} onPress={() => setReceipt(s)} style={[styles.card, kit.between, { padding: 12 }]}><Text style={{ flex: 1, color: colors.text }}>{checkNumber(s.id)} · {time(s.createdAt)} · {s.returnOf ? tr("Vozvrat") : PAY[s.paymentType] ?? s.paymentType}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(s.totalAmount)}</Text></Pressable>
      )) : <Empty>{tr("Bugun hali sotuv qilmadingiz")}</Empty>}
      {receipt ? <ReceiptSheet sale={receipt} onClose={() => setReceipt(null)} /> : null}
    </Page>
  );
}

/** Do'kon admini: butun do'konning bugungi holati. */
function Admin() {
  const { venueId, id: userId } = useUser(), when = thisMonth(), day = isoDay(new Date());
  const sales = useLoad<Sale[]>(`/api/venues/${venueId}/retail/sales?day=${day}`), collected = useLoad<Collections>(`/api/venues/${venueId}/debt-payments?start=${day}&end=${day}`);
  const profit = useLoad<ProfitReport>(`/api/venues/${venueId}/retail/profit-report?year=${when.year}&month=${when.month}`);
  const debts = useLoad<Overview>(`/api/venues/${venueId}/retail/dashboard?period=day&year=${when.year}&month=${when.month}`);
  const products = useLoad<Product[]>(`/api/venues/${venueId}/products`), orders = useLoad<Order[]>("/api/retail/customer-orders");
  const all = [profit, debts, products, orders, sales, collected], error = all.find(x => x.error)?.error ?? "";
  if (!profit.data || !debts.data || !products.data || !orders.data || !sales.data || !collected.data) return <Waiting error={error} onRetry={() => { all.forEach(x => { x.load(); }); }} />;
  const { today, daily } = profit.data, stock = stockReport(products.data);
  const waiting = orders.data.filter(o => !["delivered", "cancelled"].includes(o.status));
  return (
    <Page refreshing={profit.refreshing} onRefresh={() => { profit.refresh(); debts.load(); products.load(); orders.load(); sales.load(); collected.load(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Heading>{tr("Bugun, {0}", day.split("-").reverse().join("."))}</Heading>
      <Stats>
        <Stat label={tr("Daromad")} value={formatMoney(today.exact.revenue)} note={tr("{0} ta sotuv", today.salesCount)} />
        <Stat label={tr("Sof foyda")} value={formatMoney(today.exact.profit)} tone={today.profit < 0 ? "bad" : undefined} note={tr("tannarx va xarajat ayirilgan")} />
        <Stat label={tr("Ombor qoldig'i")} value={formatMoney(stock.sale)} note={tr("tan narxda: {0}", formatMoney(stock.cost))} />
        <Stat label={tr("Mijozlar qarzi")} value={formatMoney(debts.data.remainingDebt)} note={tr("{0} ta mijoz", debts.data.debtorsCount)} />
      </Stats>
      <Heading>{tr("Bugungi savdo va qarz undiruvi")}</Heading>
      <StaffMoneyList sales={sales.data} collectors={collected.data.collectors} userId={userId} />
      <Card title={tr("Shu oy: daromad va sof foyda")} note={tr("Daromad {0}, sof foyda {1}", formatMoney(daily.totals.exact.revenue), formatMoney(daily.totals.exact.profit))}>
        <ProfitChart report={profit.data} period="daily" when={when} />
      </Card>
      <MissingCost names={profit.data.missingCost} />
      <Small title={tr("Barcha hisobotlar")} icon="stats-chart-outline" solid onPress={() => router.push("/analytics")} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Small title={tr("Bugungi sotuvlar")} icon="list-outline" onPress={() => router.push("/sales")} />
        <Small title={tr("Mijozlar va qarz")} icon="people-outline" onPress={() => router.push("/debts")} />
      </View>
      <Heading>{tr("Kutayotgan buyurtmalar ({0})", waiting.length)}</Heading>
      <OrderRows orders={waiting} empty={tr("Kutayotgan buyurtma yo'q")} />
      <StockRows products={products.data} />
    </Page>
  );
}

function Courier() {
  const day = isoDay(new Date());
  const work = useLoad<MyWork>(`/api/retail/my-work?start=${day}&end=${day}`), orders = useLoad<Order[]>("/api/retail/customer-orders");
  const error = work.error || orders.error;
  if (!work.data || !orders.data) return <Waiting error={error} onRetry={() => { work.load(); orders.load(); }} />;
  const ready = orders.data.filter(o => o.status === "ready"), mine = orders.data.filter(o => o.status === "delivering");
  const sum = (cash: boolean) => formatMoney(exactSum(work.data!.deliveries.filter(d => (d.paymentType === "cash") === cash).map(d => d.totalAmount)));
  return (
    <Page refreshing={orders.refreshing} onRefresh={() => { orders.refresh(); work.load(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Stats>
        <Stat label={tr("Olib ketishga tayyor")} value={tr("{0} ta", ready.length)} note={tr("do'konda kutmoqda")} />
        <Stat label={tr("Yo'lda")} value={tr("{0} ta", mine.length)} note={tr("siz olgan buyurtmalar")} />
        <Stat label={tr("Bugun topshirganim")} value={tr("{0} ta", work.data.deliveries.length)} />
        <Stat label={tr("Naqd olgan pulim")} value={sum(true)} note={tr("karta va o'tkazma: {0}", sum(false))} />
      </Stats>
      <Small title={tr("Hisobotlarim")} icon="bar-chart-outline" onPress={() => router.push("/report")} />
      <Heading>{tr("Yo'ldagi buyurtmalarim")}</Heading><OrderRows orders={mine} empty={tr("Yo'lda buyurtma yo'q")} />
      <Heading>{tr("Olib ketishga tayyor")}</Heading><OrderRows orders={ready} empty={tr("Tayyor buyurtma yo'q")} />
    </Page>
  );
}

function Worker() {
  const { venueId } = useUser(), day = isoDay(new Date());
  const work = useLoad<MyWork>(`/api/retail/my-work?start=${day}&end=${day}`), orders = useLoad<Order[]>("/api/retail/customer-orders"), products = useLoad<Product[]>(`/api/venues/${venueId}/products`);
  const error = work.error || orders.error || products.error;
  if (!work.data || !orders.data || !products.data) return <Waiting error={error} onRetry={() => { work.load(); orders.load(); products.load(); }} />;
  const waiting = orders.data.filter(o => o.status === "new" || o.status === "accepted");
  return (
    <Page refreshing={orders.refreshing} onRefresh={() => { orders.refresh(); work.load(); products.load(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Stats>
        <Stat label={tr("Yig'iladigan buyurtmalar")} value={tr("{0} ta", waiting.length)} note={tr("yangi va qabul qilingan")} />
        <Stat label={tr("Bugun qo'shganim")} value={tr("{0} ta", work.data.added.length)} note={tr("yangi mahsulot va kirim")} />
        <StockStats products={products.data} />
      </Stats>
      <Small title={tr("Hisobotlarim")} icon="bar-chart-outline" onPress={() => router.push("/report")} />
      <Heading>{tr("Yig'iladigan buyurtmalar")}</Heading><OrderRows orders={waiting} empty={tr("Kutayotgan buyurtma yo'q")} />
      <StockRows products={products.data} />
    </Page>
  );
}

function Warehouse() {
  const { venueId } = useUser();
  const orders = useLoad<SupplierOrder[]>("/api/retail/supplier-orders"), products = useLoad<Product[]>(`/api/venues/${venueId}/products`);
  const error = orders.error || products.error;
  if (!orders.data || !products.data) return <Waiting error={error} onRetry={() => { orders.load(); products.load(); }} />;
  const waiting = orders.data.filter(o => o.status === "pending");
  return (
    <Page refreshing={orders.refreshing} onRefresh={() => { orders.refresh(); products.load(); }}>
      <Notice />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Stats>
        <Stat label={tr("Qabul kutayotgan yuk")} value={tr("{0} ta", waiting.length)} />
        <StockStats products={products.data} />
      </Stats>
      <Heading>{tr("Qabul kutayotgan yuklar")}</Heading>
      {waiting.length ? waiting.slice(0, 8).map(o => (
        <Pressable key={o.id} accessibilityRole="button" onPress={() => router.push("/supplies")} style={[styles.card, kit.between, { padding: 12 }]}>
          <Text style={{ flex: 1, color: colors.text }}>{tr("{0} · {1} xil", o.supplierName ?? "—", o.items.length)}</Text><Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(o.totalAmount)}</Text>
        </Pressable>
      )) : <Empty>{tr("Kutayotgan yuk yo'q")}</Empty>}
      <StockRows products={products.data} />
    </Page>
  );
}

export default function Home() {
  const { role, name, phone } = useUser();
  if (role === "shop_admin") return <Admin />;
  if (role === "supplier") return <SupplierHome />;
  if (role === "admin") return <CafeAdmin />;
  if (role === "kassir") return <CafeCashier />;
  if (role === "dastavkachi") return <CafeCourier />;
  if (role === "waiter") return <WaiterHome />;
  if (role === "oshpaz") return <Kitchen />;
  if (canSee(role, "sell")) return <Cashier />;
  if (role === "warehouse_delivery") return <Courier />;
  if (role === "shop_worker") return <Worker />;
  if (role === "warehouse_manager") return <Warehouse />;
  return (
    <Page>
      <Notice />
      <Text style={styles.title}>{name || phone}</Text>
      <Text style={styles.muted}>{ROLE_NAMES[role] ?? role}</Text>
      <View style={styles.card}><Text style={{ color: colors.text }}>{tr("Bu rol uchun ekranlar ilovada hali yo'q. Hozircha brauzerda resca.uz saytidan foydalaning.")}</Text></View>
      {scans(role) ? <Small title={tr("Kod skanerlash")} icon="barcode-outline" onPress={() => router.push("/scan")} /> : null}
    </Page>
  );
}

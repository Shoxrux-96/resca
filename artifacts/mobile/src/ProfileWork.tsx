// Profildagi "Mening ishim": har rolga o'z ko'rsatkichlari
import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import type { SupplierOrder } from "./accept";
import type { Product } from "./api";
import { paidOnly, type CafeWork, type PaidOrder } from "./cafe";
import { Chips, Empty, Heading, isoDay, kit, Pair, Small, Stat, Stats } from "./kit";
import { exactSum, formatMoney, formatNumber } from "./money";
import { cashierDay, stockAttention, type Collections, type MyWork, type Sale } from "./retail";
import { thisMonth } from "./reports";
import { useLoad, useUser } from "./session";
import { MoneyBlocks } from "./StaffMoney";
import type { SupplierReport } from "./supplier";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

const State = ({ error }: { error: string }) => (error ? <Text style={styles.error}>{error}</Text> : <Empty>{tr("Yuklanmoqda...")}</Empty>);

/** Kassir va admin: o'zining savdosi va undirgan qarzi, to'lov turlari bilan. */
function Seller({ cafe }: { cafe?: boolean }) {
  const { id, venueId } = useUser(), day = isoDay(new Date());
  const shop = useLoad<Sale[]>(cafe ? null : `/api/venues/${venueId}/retail/sales?day=${day}`), paid = useLoad<PaidOrder[]>(cafe ? `/api/venues/${venueId}/orders?dateFrom=${day}&dateTo=${day}` : null);
  const sales = cafe ? { data: paid.data && paidOnly(paid.data), error: paid.error } : shop, debts = useLoad<Collections>(`/api/venues/${venueId}/debt-payments?start=${day}&end=${day}`);
  return (
    <>
      <Heading>{tr("Bugungi ishim")}</Heading>
      {sales.data && debts.data ? <View style={[styles.card, { padding: 14, gap: 10 }]}><MoneyBlocks money={cashierDay(sales.data, debts.data.collectors, id)} /></View> : <State error={sales.error || debts.error} />}
      <Small title={tr("Hamma hodimlar savdosi")} icon="people-outline" onPress={() => router.push({ pathname: "/sales", params: { tab: "staff" } })} />
    </>
  );
}

/** Dastavkachi va ishchi: topshirgan buyurtmalari va qo'shgan mahsulotlari. */
function Worker({ courier }: { courier: boolean }) {
  const [period, setPeriod] = useState<"day" | "month">("day");
  const now = new Date(), today = isoDay(now), start = period === "day" ? today : `${today.slice(0, 7)}-01`;
  const { data, error } = useLoad<MyWork>(`/api/retail/my-work?start=${start}&end=${today}`);
  const list = data?.deliveries ?? [], sum = (type?: string) => exactSum(list.filter(d => !type || d.paymentType === type).map(d => d.totalAmount));
  const created = data?.added.filter(a => a.isNew).length ?? 0;
  return (
    <>
      <Heading>{tr("Mening ishim")}</Heading>
      <Chips value={period} options={[["day", tr("Bugun")], ["month", tr("Shu oy")]]} onChange={setPeriod} />
      {!data ? <State error={error} /> : (
        <>
          <Stats>
            {courier ? <Stat label={tr("Topshirgan buyurtmalarim")} value={tr("{0} ta", list.length)} note={formatMoney(sum())} /> : null}
            <Stat label={tr("Qo'shgan mahsulotlarim")} value={tr("{0} ta", data.added.length)} note={tr("yangi: {0} ta, kirim: {1} ta", created, data.added.length - created)} />
          </Stats>
          {courier ? (
            <View style={[styles.card, { padding: 14 }]}>
              <Text style={kit.bold}>{tr("Mijozlardan olgan pulim")}</Text>
              <Pair label={tr("Naqd")} value={sum("cash")} /><Pair label={tr("Karta")} value={sum("card")} /><Pair label={tr("O'tkazma")} value={sum("transfer")} /><Pair label={tr("Jami")} value={sum()} bold />
            </View>
          ) : null}
        </>
      )}
      <Small title={tr("Hisobotlarim")} icon="bar-chart-outline" onPress={() => router.push("/report")} />
    </>
  );
}

function Warehouse() {
  const { venueId } = useUser(), month = isoDay(new Date()).slice(0, 7);
  const orders = useLoad<SupplierOrder[]>("/api/retail/supplier-orders"), products = useLoad<Product[]>(`/api/venues/${venueId}/products`);
  if (!orders.data || !products.data) return <State error={orders.error || products.error} />;
  const got = orders.data.filter(o => o.status === "received" && isoDay(new Date(o.receivedAt ?? o.createdAt)).startsWith(month)), s = stockAttention(products.data);
  return (
    <>
      <Heading>{tr("Ombor holati")}</Heading>
      <Stats>
        <Stat label={tr("Shu oy qabul qilingan yuk")} value={tr("{0} ta", got.length)} note={formatMoney(exactSum(got.map(o => o.totalAmount)))} />
        <Stat label={tr("Qabul kutayotgan yuk")} value={tr("{0} ta", orders.data.filter(o => o.status === "pending").length)} />
        <Stat label={tr("Mahsulotlar")} value={tr("{0} xil", products.data.length)} note={tr("kam qolgan: {0} ta", s.low.length)} />
        <Stat label={tr("Muddati o'tgan")} value={tr("{0} ta", s.expired)} tone={s.expired ? "bad" : undefined} />
      </Stats>
    </>
  );
}

function Supplier() {
  const { year } = thisMonth(), { data, error } = useLoad<SupplierReport>(`/api/supplier/report?year=${year}`);
  if (!data) return <State error={error} />;
  const t = data.totals;
  return (
    <>
      <Heading>{tr("{0}-yildagi ishim", year)}</Heading>
      <Stats>
        <Stat label={tr("Qabul qilingan summa")} value={formatMoney(t.accepted)} note={tr("{0} ta yuk xati", t.acceptedCount)} />
        <Stat label={tr("Kutilmoqda")} value={formatMoney(t.pending)} note={tr("{0} ta yuk xati", t.pendingCount)} />
        <Stat label={tr("Korxonalarim")} value={tr("{0} ta", data.byShop.length)} note={data.byShop.map(s => s.name).slice(0, 3).join(", ")} />
        <Stat label={tr("Rad etilgan")} value={tr("{0} ta", t.rejectedCount)} note={formatMoney(t.rejected)} />
      </Stats>
    </>
  );
}

/** Ofitsiant savdosi yoki oshpaz pishirgan taomlar. */
function Cafe({ chef }: { chef: boolean }) {
  const { venueId } = useUser(), [period, setPeriod] = useState<"day" | "month">("day");
  const today = isoDay(new Date()), start = period === "day" ? today : `${today.slice(0, 7)}-01`;
  const { data, error } = useLoad<CafeWork>(`/api/venues/${venueId}/my-work?start=${start}&end=${today}`);
  return (
    <>
      <Heading>{tr("Mening ishim")}</Heading>
      <Chips value={period} options={[["day", tr("Bugun")], ["month", tr("Shu oy")]]} onChange={setPeriod} />
      {!data ? <State error={error} /> : (
        <>
          <Stats>
            <Stat label={chef ? tr("Pishirgan buyurtmalarim") : tr("To'langan buyurtmalarim")} value={tr("{0} ta", data.orders)} />
            {chef ? <Stat label={tr("Pishirgan taomlarim")} value={tr("{0} ta", formatNumber(exactSum(data.dishes.map(d => d.totalSold))))} /> : <Stat label={tr("Savdom")} value={formatMoney(data.total)} note={Number(data.service) ? tr("xizmat haqi: {0}", formatMoney(data.service)) : undefined} />}
          </Stats>
          {data.dishes.length ? (
            <View style={[styles.card, { padding: 14 }]}>
              <Text style={kit.bold}>{chef ? tr("Taomlar") : tr("Sotgan taomlarim")}</Text>
              {data.dishes.slice(0, 10).map(d => <View key={d.productId} style={kit.between}><Text style={{ flex: 1, color: colors.text }}>{d.productName}</Text><Text style={styles.muted}>{tr("{0} ta{1}", formatNumber(d.totalSold), chef ? "" : `, ${formatMoney(d.revenue)}`)}</Text></View>)}
            </View>
          ) : null}
        </>
      )}
    </>
  );
}

/** Kafe dastavkachisi: topshirgan buyurtmalari va mijozlardan olgan puli. */
function Courier() {
  const { venueId } = useUser(), [period, setPeriod] = useState<"day" | "month">("day");
  const today = isoDay(new Date()), start = period === "day" ? today : `${today.slice(0, 7)}-01`;
  const { data, error } = useLoad<CafeWork>(`/api/venues/${venueId}/my-work?start=${start}&end=${today}`), sum = (kind: string) => data?.byPayment[kind] ?? 0;
  return (
    <>
      <Heading>{tr("Mening ishim")}</Heading>
      <Chips value={period} options={[["day", tr("Bugun")], ["month", tr("Shu oy")]]} onChange={setPeriod} />
      {!data ? <State error={error} /> : (
        <View style={[styles.card, { padding: 14 }]}>
          <Text style={kit.bold}>{tr("Topshirgan buyurtmalarim: {0} ta", data.orders)}</Text>
          <Pair label={tr("Naqd olgan pulim")} value={sum("cash")} /><Pair label={tr("Karta")} value={sum("card")} /><Pair label={tr("O'tkazma")} value={sum("transfer")} /><Pair label={tr("Jami")} value={data.total} bold />
        </View>
      )}
    </>
  );
}

export function ProfileWork() {
  const { role } = useUser();
  if (role === "shop_admin" || role === "shop_kassir") return <Seller />;
  if (role === "warehouse_delivery" || role === "shop_worker") return <Worker courier={role === "warehouse_delivery"} />;
  if (role === "warehouse_manager") return <Warehouse />;
  if (role === "supplier") return <Supplier />;
  if (role === "admin" || role === "kassir") return <Seller cafe />;
  if (role === "dastavkachi") return <Courier />;
  if (role === "waiter" || role === "oshpaz") return <Cafe chef={role === "oshpaz"} />;
  return null;
}

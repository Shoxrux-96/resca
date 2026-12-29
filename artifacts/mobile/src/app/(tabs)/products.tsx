import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";

import type { Product } from "../../api";
import { AddProduct } from "../../AddProduct";
import { Batches } from "../../Batches";
import { Dishes } from "../../Dishes";
import { Chips, Empty, kit, SearchBox, Small, Waiting } from "../../kit";
import { formatMoney } from "../../money";
import { Photo, PhotoSheet } from "../../Photo";
import { Receive } from "../../Receive";
import { dayText, stockAttention } from "../../retail";
import { isCafe, seesBatches } from "../../roles";
import { useLoad, useSession, useUser } from "../../session";
import { LOW_STOCK_LIMIT, stockText } from "../../stock";
import { colors, styles } from "../../ui";
import { tr, trv } from "../../i18n";

type Filter = "all" | "low" | "expiring" | "photo";

export default function Products() {
  return isCafe(useUser().role) ? <Dishes /> : <ShopProducts />;
}

function ShopProducts() {
  const { session, signOut } = useSession();
  const { data, error, load, refresh, refreshing } = useLoad<Product[]>(session ? `/api/venues/${session.user.venueId}/products` : null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<number | null>(null);
  const [panel, setPanel] = useState<{ kind: "receive" | "batches" | "photo"; product: Product } | "add" | null>(null);
  const alerts = useMemo(() => stockAttention(data ?? []), [data]);
  if (!session) return null;
  if (!data) return <Waiting error={error} onRetry={load} />;

  const noPhoto = data.filter(p => !p.imageUrl);
  const q = search.trim().toLowerCase(), left = new Map(alerts.expiring.map(p => [p.id, p.left]));
  const list = (filter === "low" ? alerts.low : filter === "expiring" ? alerts.expiring : filter === "photo" ? noPhoto : data).filter(p => !q || `${p.name} ${p.category} ${p.barcode ?? ""}`.toLowerCase().includes(q));
  const close = () => setPanel(null), saved = () => { close(); load(); };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <SearchBox value={search} onChange={setSearch} placeholder={tr("Nomi yoki kodi")} />
          <Small title={tr("Skaner")} icon="barcode-outline" solid onPress={() => router.push("/scan")} />
        </View>
        <Chips value={filter} options={[["all", tr("Hammasi ({0})", data.length)], ["low", tr("Kam ({0})", alerts.low.length)], ["expiring", tr("Muddati ({0})", alerts.expiring.length)], ["photo", tr("Rasmsiz ({0})", noPhoto.length)]]} onChange={setFilter} />
        <Small title={tr("Yangi mahsulot")} icon="add" onPress={() => setPanel("add")} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <FlatList data={list} keyExtractor={p => String(p.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 8 }} refreshing={refreshing} onRefresh={refresh} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Empty>{tr("Mahsulot yo'q")}</Empty>}
        renderItem={({ item: p }) => {
          const stock = p.stock ?? 0, days = left.get(p.id);
          return (
            <View style={[styles.card, { padding: 12 }]}>
              <Pressable accessibilityRole="button" onPress={() => setOpen(open === p.id ? null : p.id)} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Photo url={p.imageUrl} category={p.category} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                <View style={kit.between}>
                  <Text style={{ flex: 1, fontWeight: "600", fontSize: 16, color: colors.text }}>{p.name}</Text>
                  <Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(p.price)}</Text>
                </View>
                <View style={kit.between}>
                  <Text style={[styles.muted, { flex: 1 }]} numberOfLines={1}>{trv(p.category)}</Text>
                  <Text style={{ fontWeight: "600", color: stock <= 0 ? colors.danger : stock <= LOW_STOCK_LIMIT ? "#B45309" : "#047857" }}>{p.stock == null ? tr("yuritilmaydi") : stock <= 0 ? tr("Tugagan") : stockText(p)}</Text>
                </View>
                {days !== undefined ? <Text style={{ color: days < 0 ? colors.danger : "#B45309" }}>{dayText(days)}</Text> : null}
                </View>
              </Pressable>
              {open === p.id ? (
                <View style={{ gap: 8, marginTop: 6 }}>
                  {p.barcode ? <Text style={styles.muted}>{tr("Kod: {0}", p.barcode)}</Text> : null}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Small title={tr("Kirim")} icon="add-circle-outline" solid onPress={() => setPanel({ kind: "receive", product: p })} />
                    {seesBatches(session.user.role) ? <Small title={tr("Partiyalar")} onPress={() => setPanel({ kind: "batches", product: p })} /> : null}
                    {!p.imageUrl || session.user.role === "shop_admin" ? <Small title={p.imageUrl ? tr("Rasmi") : tr("Rasm qo'yish")} icon="camera-outline" onPress={() => setPanel({ kind: "photo", product: p })} /> : null}
                  </View>
                </View>
              ) : null}
            </View>
          );
        }} />
      {panel === "add" ? <AddProduct session={session} code="" onSaved={saved} onCancel={close} onExpired={signOut} /> : null}
      {panel && panel !== "add" && panel.kind === "receive" ? <Receive session={session} product={panel.product} code="" onSaved={saved} onClose={close} onExpired={signOut} /> : null}
      {panel && panel !== "add" && panel.kind === "photo" ? <PhotoSheet product={panel.product} onSaved={saved} onClose={close} /> : null}
      {panel && panel !== "add" && panel.kind === "batches" ? <Batches product={panel.product} onClose={close} /> : null}
    </View>
  );
}

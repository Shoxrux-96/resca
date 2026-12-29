// Kafe mahsulotlari: tayyor mahsulotlar (menyu) va masalliqlar. Kassir va admin qo'shadi, narxini o'zgartiradi, tugaganini vaqtincha o'chirib qo'yadi
import { useState } from "react";
import { Alert, FlatList, Pressable, Switch, Text, View } from "react-native";

import type { Product } from "./api";
import { categoryName, type InvItem } from "./cafe-catalog";
import { byCode, CafeProduct, directItem, type Kind, type Target } from "./CafeProduct";
import { CodeScanner } from "./CodeScanner";
import { Chips, Empty, kit, SearchBox, Small, Waiting } from "./kit";
import { Categories, dishFilter } from "./Menu";
import { formatMoney, formatNumber } from "./money";
import { Photo } from "./Photo";
import { useLoad, useSend, useUser } from "./session";
import { colors, styles } from "./ui";
import { tr, trv } from "./i18n";

export function Dishes() {
  const { venueId } = useUser(), { send, busy } = useSend(), path = `/api/venues/${venueId}/products`;
  const { data, error, load, refresh, refreshing, setData } = useLoad<Product[]>(path), stock = useLoad<InvItem[]>(`/api/venues/${venueId}/inventory`);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState<Kind>("ready");
  const [target, setTarget] = useState<Target | null>(null);
  const [scanning, setScanning] = useState(false);
  if (!data || !stock.data) return <Waiting error={error || stock.error} onRetry={() => { load(); stock.load(); }} />;
  const items = stock.data, raws = items.filter(i => i.itemType !== "direct"), q = search.trim().toLowerCase();
  const reload = () => { setTarget(null); load(); stock.load(); };
  const open = (code: string) => { setScanning(false); setTarget(byCode(data, items, code) ?? { kind, code }); };
  const toggle = async (p: Product, isAvailable: boolean) => {
    const mark = (v: boolean) => setData(list => (list ?? []).map(x => (x.id === p.id ? { ...x, isAvailable: v } : x)));
    mark(isAvailable);
    try {
      await send(`${path}/${p.id}`, { isAvailable }, "PATCH");
    } catch (e) {
      mark(!isAvailable);
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: "row", gap: 8, padding: 12 }}>
        <SearchBox value={search} onChange={setSearch} placeholder={tr("Nomi yoki kodi")} />
        <Small title={tr("Skaner")} icon="barcode-outline" onPress={() => setScanning(true)} />
      </View>
      <View style={{ paddingHorizontal: 12, paddingBottom: 10, gap: 10 }}>
        <Chips value={kind} options={[["ready", tr("Tayyor mahsulotlar") + ` (${data.length})`], ["raw", tr("Masalliqlar") + ` (${raws.length})`]]} onChange={setKind} />
        <Small title={tr("Yangi mahsulot")} icon="add" solid onPress={() => setTarget({ kind })} />
      </View>
      {kind === "ready" ? <Categories dishes={data} value={category} onChange={setCategory} /> : null}
      {error ? <Text style={[styles.error, { paddingHorizontal: 12 }]}>{error}</Text> : null}
      {kind === "raw" ? (
        <FlatList data={raws.filter(i => !q || `${i.name} ${i.barcode ?? ""}`.toLowerCase().includes(q))} keyExtractor={i => String(i.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 8 }} refreshing={stock.refreshing} onRefresh={stock.refresh} keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Empty>{tr("Masalliq hali yo'q")}</Empty>}
          renderItem={({ item: i }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("{0} tahrirlash", i.name)} onPress={() => setTarget({ item: i })} style={({ pressed }) => [styles.card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 }, pressed && { opacity: 0.6 }]}>
              <Photo url={i.imageUrl} category={i.category} size={52} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: "600", fontSize: 16, color: colors.text }}>{i.name}</Text>
                <Text style={styles.muted}>{categoryName(i.category)}</Text>
              </View>
              <Text style={{ fontWeight: "700", color: i.quantity <= i.minQuantity ? colors.danger : colors.text }}>{formatNumber(i.quantity)} {trv(i.unit)}</Text>
            </Pressable>
          )} />
      ) : <FlatList data={dishFilter(data, category, search)} keyExtractor={p => String(p.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 8 }} refreshing={refreshing} onRefresh={refresh} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Empty>{tr("Mahsulot yo'q")}</Empty>}
        renderItem={({ item: p }) => {
          const on = p.isAvailable !== false;
          return (
            <View style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("{0} tahrirlash", p.name)} onPress={() => setTarget({ product: p, item: directItem(items, p) })} style={({ pressed }) => [{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, opacity: on ? 1 : 0.5 }, pressed && { opacity: 0.6 }]}>
                <Photo url={p.imageUrl} category={p.category} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: "600", fontSize: 16, color: colors.text }}>{p.name}</Text>
                  <Text style={styles.muted}>{trv(p.category)}</Text>
                  <Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(p.price)}{p.isScale ? ` / ${trv(p.unit)}` : ""}{p.stock != null ? `  ·  ${formatNumber(p.stock)} ${trv(p.unit)}` : ""}</Text>
                </View>
              </Pressable>
              <View style={{ alignItems: "center" }}>
                <Switch accessibilityLabel={tr("{0} sotuvda", p.name)} value={on} disabled={busy} onValueChange={v => toggle(p, v)} trackColor={{ true: "#FFB3B3", false: colors.border }} thumbColor={on ? colors.primary : "#fff"} />
                <Text style={[kit.row, styles.muted, { fontSize: 12 }]}>{on ? tr("Sotuvda") : tr("Tugagan")}</Text>
              </View>
            </View>
          );
        }} />}
      {scanning ? <CodeScanner message={tr("Kamerani shtrix-kodga yoki kvadrat kodga qarating")} onCode={open} onClose={() => setScanning(false)} done={tr("Yopish")} /> : null}
      {target ? <CafeProduct key={`${target.product?.id}-${target.item?.id}`} target={target} products={data} items={items} onOpen={setTarget} onSaved={saved => { setKind(saved); reload(); }} onClose={reload} /> : null}
    </View>
  );
}

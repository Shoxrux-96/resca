// Taomlar menyusi va savat: ofitsiantning stol ekrani ham, kassir sotuvi ham shundan foydalanadi
import Ionicons from "@expo/vector-icons/Ionicons";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState, type ReactNode } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import type { Product } from "./api";
import { CodeScanner } from "./CodeScanner";
import { Empty, IconButton, kit, SearchBox } from "./kit";
import { exactSum, formatMoney, formatNumber, roundTiyin } from "./money";
import { Photo } from "./Photo";
import { findByScan } from "./scan-code";
import { Button, colors, styles } from "./ui";
import { tr, trv } from "./i18n";

export function useCart(dishes: Product[]) {
  const [saved, setSaved] = useState<Record<number, number>>({});
  const count = (p: Product) => saved[p.id] ?? 0, picked = dishes.filter(count);
  return {
    count, picked, /** Tortiladigan taom bitta sanaladi */ total: picked.reduce((n, p) => n + (p.isScale ? 1 : count(p)), 0), sum: exactSum(picked.map(p => roundTiyin(p.price * count(p)))), items: picked.map(p => ({ productId: p.id, quantity: count(p) })),
    change: (p: Product, by: number) => setSaved(c => { const n = Math.max(0, (c[p.id] ?? 0) + by), next = { ...c, [p.id]: n }; if (!n) delete next[p.id]; return next; }),
    weigh: (p: Product, quantity: number) => setSaved(c => { const next = { ...c, [p.id]: quantity }; if (!quantity) delete next[p.id]; return next; }),
    clear: () => setSaved({}),
  };
}

export function Categories({ dishes, value, onChange }: { dishes: Product[]; value: string; onChange: (category: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 10 }}>
      {["", ...new Set(dishes.map(p => p.category))].map(c => (
        <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: c === value }} onPress={() => onChange(c)} style={[kit.chip, c === value && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
          <Text style={{ fontWeight: "600", color: c === value ? "#fff" : colors.text }}>{c ? trv(c) : tr("Hammasi")}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
export const dishFilter = (dishes: Product[], category: string, search: string) => dishes.filter(p => (!category || p.category === category) && `${p.name} ${p.barcode ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));

/** Tarozidagi og'irlik: 0,35 yoki 0.35, grammgacha. Ro'yxat ichida emas, alohida oynada: ro'yxat siljisa klaviatura yopilib qolardi. */
function WeightDialog({ product: p, value, onDone, onClose }: { product: Product; value: number; onDone: (quantity: number) => void; onClose: () => void }) {
  const [text, setText] = useState(value ? String(value).replace(".", ",") : "");
  const quantity = Number(text.replace(",", ".")) || 0;
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.5)" }}>
        <View style={[styles.card, { gap: 14 }]}>
          <View style={kit.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>{p.name}</Text>
              <Text style={styles.muted}>{formatMoney(p.price)} / {trv(p.unit)}</Text>
            </View>
            <IconButton icon="close" label={tr("Yopish")} onPress={onClose} />
          </View>
          <View style={kit.row}>
            <TextInput autoFocus accessibilityLabel={tr("{0}: og'irligi", p.name)} keyboardType="decimal-pad" placeholder="0,000" placeholderTextColor={colors.muted} value={text} selectTextOnFocus
              onChangeText={v => { if (/^\d{0,5}([.,]\d{0,3})?$/.test(v)) setText(v); }} style={[styles.input, { flex: 1, minHeight: 60, fontSize: 28, textAlign: "center", fontWeight: "800" }]} />
            <Text style={{ fontSize: 20, fontWeight: "700", color: colors.text }}>{trv(p.unit)}</Text>
          </View>
          <Text style={{ fontSize: 20, fontWeight: "800", textAlign: "right", color: colors.text }}>{formatMoney(roundTiyin(p.price * quantity))}</Text>
          {quantity ? <Button title={tr("Savatga")} onPress={() => onDone(quantity)} /> : <Text style={[styles.muted, { textAlign: "center" }]}>{tr("Tarozidagi og'irlikni yozing")}</Text>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** `footer` savatda taom bo'lganda chiqadi, tepasida soni va jami summa turadi. */
export function Menu({ dishes, cart, footer }: { dishes: Product[]; cart: ReturnType<typeof useCart>; footer: ReactNode }) {
  const header = useHeaderHeight();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [weighing, setWeighing] = useState<Product | null>(null); // og'irligi yozilayotgan taom
  const [scanning, setScanning] = useState(false);
  const [seen, setSeen] = useState<{ text: string; bad?: boolean } | null>(null);
  const scanned = (code: string) => {
    const p = findByScan(dishes, code);
    if (!p) return setSeen({ text: tr("Mahsulot topilmadi"), bad: true });
    if (p.isScale) { setScanning(false); setWeighing(p); return; }
    cart.change(p, 1);
    setSeen({ text: tr("{0}: savatda {1} ta", p.name, cart.count(p) + 1) });
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={header}>
      <View style={{ flexDirection: "row", padding: 12 }}><SearchBox value={search} onChange={setSearch} placeholder={tr("Taom nomi")} /><IconButton icon="barcode-outline" label={tr("Skaner")} onPress={() => { setSeen(null); setScanning(true); }} /></View>
      <Categories dishes={dishes} value={category} onChange={setCategory} />
      <FlatList data={dishFilter(dishes, category, search)} keyExtractor={p => String(p.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 8 }} keyboardShouldPersistTaps="handled" ListEmptyComponent={<Empty>{tr("Taom topilmadi")}</Empty>}
        renderItem={({ item: p }) => {
          const n = cart.count(p);
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("{0} qo'shish", p.name)} onPress={() => (p.isScale ? setWeighing(p) : cart.change(p, 1))} style={({ pressed }) => [styles.card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 8, paddingRight: 12 }, n > 0 && { borderColor: colors.primary }, pressed && { opacity: 0.7 }]}>
              <Photo url={p.imageUrl} category={p.category} size={64} />
              <View style={{ flex: 1, gap: 2 }}><Text style={{ fontWeight: "600", fontSize: 16, color: colors.text }}>{p.name}</Text><Text style={{ fontWeight: "700", fontSize: 16, color: colors.primaryText }}>{formatMoney(p.price)}{p.isScale ? ` / ${trv(p.unit)}` : ""}</Text></View>
              {p.isScale ? (n ? (
                <View style={kit.row}>
                  <Text style={{ fontWeight: "800", fontSize: 16, color: colors.text }}>{formatNumber(n)} {trv(p.unit)}</Text>
                  <IconButton icon="close-circle-outline" label={tr("{0}: olib tashlash", p.name)} onPress={() => cart.weigh(p, 0)} />
                </View>
              ) : <Ionicons name="scale-outline" size={22} color={colors.muted} />) : n ? (
                <View style={kit.row}>
                  <IconButton icon="remove" label={tr("{0} kamaytirish", p.name)} onPress={() => cart.change(p, -1)} />
                  <Text style={{ minWidth: 24, textAlign: "center", fontSize: 18, fontWeight: "800", color: colors.text }}>{n}</Text>
                  <IconButton icon="add" label={tr("{0} ko'paytirish", p.name)} onPress={() => cart.change(p, 1)} />
                </View>
              ) : null}
            </Pressable>
          );
        }} />
      {cart.total ? (
        <View style={{ padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
          <View style={kit.between}><Text style={styles.muted}>{tr("{0} ta taom", cart.total)}</Text><Text style={{ fontSize: 20, fontWeight: "800", color: colors.text }}>{formatMoney(cart.sum)}</Text></View>
          {footer}
        </View>
      ) : null}
      {weighing ? <WeightDialog product={weighing} value={cart.count(weighing)} onDone={v => { cart.weigh(weighing, v); setWeighing(null); }} onClose={() => setWeighing(null)} /> : null}
      {scanning ? <CodeScanner message={seen?.text ?? tr("Kamerani shtrix-kodga yoki kvadrat kodga qarating")} bad={seen?.bad} onCode={scanned} onClose={() => setScanning(false)} /> : null}
    </KeyboardAvoidingView>
  );
}

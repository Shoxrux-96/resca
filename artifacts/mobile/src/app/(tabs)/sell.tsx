import { useMemo, useState } from "react";
import { Alert, FlatList, Pressable, Text, TextInput, View } from "react-native";

import { ApiError, type Product } from "../../api";
import { emptyPay, gross, hasPack, lineError, lineUnit, payment, saleBody, totals, units, type Line, type Pay, type Promo } from "../../cart";
import { CafeSell } from "../../CafeSell";
import { CodeScanner } from "../../CodeScanner";
import { Chips, Empty, IconButton, Pair, SearchBox, Small, Waiting, kit } from "../../kit";
import { formatMoney, formatNumber } from "../../money";
import { num } from "../../product-form";
import type { Sale } from "../../retail";
import { PayForm, Labeled } from "../../PayForm";
import { Photo } from "../../Photo";
import { ReceiptSheet } from "../../ReceiptSheet";
import { isCafe } from "../../roles";
import { findByScan } from "../../scan-code";
import { useLoad, useSend, useSession, useUser } from "../../session";
import { Sheet } from "../../Sheet";
import { isCountUnit, stockText } from "../../stock";
import { Button, colors, styles } from "../../ui";
import { tr, trv } from "../../i18n";

type Done = { sale: Sale; change: number };

export default function Sell() {
  return isCafe(useUser().role) ? <CafeSell /> : <ShopSell />;
}

function ShopSell() {
  const { venueId } = useUser();
  const { api } = useSession();
  const { send, busy } = useSend();
  const { data: products, error, load } = useLoad<Product[]>(`/api/venues/${venueId}/products`);
  const [search, setSearch] = useState("");
  const [saved, setCart] = useState<Line[]>([]);
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState({ text: tr("Mahsulot kodini kameraga tuting"), bad: false });
  const [paying, setPaying] = useState(false);
  const [pay, setPay] = useState<Pay>(emptyPay);
  const [discount, setDiscount] = useState("");
  const [promo, setPromo] = useState<Promo | null>(null);
  const [promoText, setPromoText] = useState("");
  const [problem, setProblem] = useState("");
  // Javobi kelmay qolgan savdo: aynan shu ma'lumot qayta yuboriladi, shunda server uni ikki marta yozmaydi
  const [unsure, setUnsure] = useState<{ body: ReturnType<typeof saleBody>; total: number; change: number } | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  // Narx yoki qoldiq boshqa joyda o'zgarsa, savatdagi mahsulot ham yangilanadi
  const cart = useMemo(() => saved.map(l => ({ ...l, product: products?.find(p => p.id === l.product.id) ?? l.product })), [saved, products]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (products ?? []).filter(p => p.isAvailable !== false && (!q || `${p.name} ${p.category} ${p.barcode ?? ""}`.toLowerCase().includes(q)));
  }, [products, search]);

  if (!products) return <Waiting error={error} onRetry={load} />;

  const edit = (id: number, patch: Partial<Line>) => setCart(c => c.map(l => (l.product.id === id ? { ...l, ...patch } : l)));
  const remove = (id: number) => setCart(c => c.filter(l => l.product.id !== id));
  /** Savatga bitta qo'shadi va kassirga ko'rsatiladigan xabarni qaytaradi. */
  const add = (p: Product): { text: string; bad: boolean } => {
    const old = cart.find(l => l.product.id === p.id);
    if (old && p.isScale) return { text: tr("{0} savatda bor, og'irligini yozing", p.name), bad: false };
    if (p.stock != null && p.stock <= 0) return { text: tr("{0}: omborda yo'q", p.name), bad: true };
    const next: Line = old ? { ...old, product: p, qty: String((num(old.qty) ?? 0) + 1) } : { product: p, qty: p.isScale ? "" : "1", byPack: false };
    if (!p.isScale && lineError(next)) return { text: `${p.name}: ${lineError(next)}`, bad: true };
    setCart(c => (old ? c.map(l => (l.product.id === p.id ? next : l)) : [...c, next]));
    return { text: `${p.name}: ${p.isScale ? tr("og'irligini savatda yozing") : `${next.qty} ${trv(lineUnit(next))}`}`, bad: false };
  };
  const step = (l: Line, by: number) => {
    const q = Number(((num(l.qty) ?? 0) + by).toFixed(7));
    if (q <= 0) return;
    const next = { ...l, qty: String(q) };
    if (by > 0 && lineError(next) === "Omborda yetarli emas") return Alert.alert(tr("Omborda yetarli emas"), tr("{0}: {1} qoldi", l.product.name, stockText(l.product)));
    edit(l.product.id, next);
  };

  const pct = num(discount) ?? 0;
  const t = totals(cart, pct, promo);
  const p = payment(pay, t.total);
  const badLine = cart.find(lineError);
  const blocker = badLine ? `${badLine.product.name}: ${lineError(badLine)}` : pct > 100 || (discount.trim() && num(discount) === null) ? tr("Chegirma 0 dan 100 gacha bo'ladi") : p.error;

  const applyPromo = async () => {
    setProblem("");
    try {
      setPromo(await api<Promo>(`/api/venues/${venueId}/promo-codes/check?code=${encodeURIComponent(promoText.trim())}`));
      setPromoText("");
    } catch (e) {
      setPromo(null);
      setProblem((e as Error).message);
    }
  };
  const clear = () => { setCart([]); setPay(emptyPay); setDiscount(""); setPromo(null); setPromoText(""); setProblem(""); setUnsure(null); setPaying(false); };
  const sell = async () => {
    const sale = unsure ?? { body: saleBody(cart, pct, promo, pay), total: t.total, change: p.change };
    setProblem("");
    try {
      const sold = await send<Sale>(`/api/venues/${venueId}/retail/sales`, sale.body);
      clear();
      setDone({ sale: sold, change: sale.change });
      load();
    } catch (e) {
      const err = e as ApiError;
      const lost = err.status === 0 || err.status >= 500;
      if (lost) setUnsure(sale);
      else if (err.status !== 409) setUnsure(null);
      setProblem(lost ? tr("Javob kelmadi, savdo yozilgan yoki yozilmagan bo'lishi mumkin. \"Qayta yuborish\"ni bosing: savdo ikki marta yozilmaydi.") : err.message);
    }
  };
  const giveUp = () => Alert.alert(tr("Savdo yozilganmi?"), tr("Savatni bo'shatishdan oldin \"Bugungi sotuvlar\" ro'yxatidan shu savdo yozilganini tekshiring."), [
    { text: tr("Ortga"), style: "cancel" }, { text: tr("Savatni bo'shatish"), style: "destructive", onPress: clear },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: "row", gap: 10, padding: 12 }}>
        <SearchBox value={search} onChange={setSearch} placeholder={tr("Mahsulot nomi yoki kodi")} />
        <Small title={tr("Skaner")} icon="barcode-outline" solid onPress={() => { setNote({ text: tr("Mahsulot kodini kameraga tuting"), bad: false }); setScanning(true); }} />
      </View>
      {error ? <Text style={[styles.error, { paddingHorizontal: 14 }]}>{error}</Text> : null}
      <FlatList data={shown} keyExtractor={x => String(x.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12, gap: 8 }}
        ListEmptyComponent={<Empty>{tr("Mahsulot topilmadi")}</Empty>}
        renderItem={({ item }) => {
          const line = cart.find(l => l.product.id === item.id);
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("{0} savatga", item.name)} onPress={() => { const r = add(item); if (r.bad) Alert.alert(tr("Qo'shilmadi"), r.text); }}
              style={({ pressed }) => [styles.card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 8, paddingRight: 12 }, line && { borderColor: colors.primary }, pressed && { opacity: 0.7 }]}>
              <Photo url={item.imageUrl} category={item.category} size={64} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: "600", fontSize: 16, color: colors.text }}>{item.name}</Text>
                <Text style={{ fontWeight: "700", fontSize: 16, color: colors.primaryText }}>{formatMoney(item.price)}</Text>
                <Text style={(item.stock ?? 1) <= 0 ? styles.error : styles.muted}>{item.stock == null ? tr("Qoldiq yuritilmaydi") : item.stock <= 0 ? tr("Tugagan") : stockText(item)}</Text>
              </View>
              {line ? <Text style={{ color: colors.primaryText, fontWeight: "700", fontSize: 16 }}>{line.qty || "?"} {trv(lineUnit(line))}</Text> : null}
            </Pressable>
          );
        }} />
      {cart.length ? (
        <View style={{ padding: 12, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Button title={tr("Savat ({0}) · {1}", cart.length, formatMoney(t.total))} onPress={() => setPaying(true)} />
        </View>
      ) : null}

      {scanning ? (
        <CodeScanner message={cart.length ? tr("{0}\nSavat: {1} xil, {2}", note.text, cart.length, formatMoney(t.total)) : note.text} bad={note.bad} onClose={() => setScanning(false)} done={tr("Savatga o'tish")}
          onCode={code => { const x = findByScan(products, code); setNote(x && x.isAvailable !== false ? add(x) : { text: tr("Bu kod bilan mahsulot topilmadi"), bad: true }); }} />
      ) : null}

      {paying ? (
        <Sheet title={tr("Savat va to'lov")} onClose={() => { if (!busy) setPaying(false); }} footer={
          <>
            {problem ? <Text style={styles.error}>{problem}</Text> : null}
            <View style={kit.between}><Text style={kit.bold}>{tr("Jami")}</Text><Text style={{ fontSize: 22, fontWeight: "700", color: colors.text }}>{formatMoney(unsure?.total ?? t.total)}</Text></View>
            {!unsure && blocker && cart.length ? <Text style={styles.muted}>{blocker}</Text> : null}
            {unsure ? <><Button title={tr("Qayta yuborish")} onPress={sell} loading={busy} /><Button title={tr("Savatni bo'shatish")} secondary onPress={giveUp} /></>
              : <Small title={busy ? tr("Yozilmoqda...") : tr("Sotish")} solid disabled={busy || !!blocker || !cart.length} onPress={sell} />}
          </>
        }>
          {unsure ? <Text style={styles.muted}>{tr("Savdo javobi kutilmoqda. Shu paytda savatni o'zgartirib bo'lmaydi.")}</Text> : !cart.length ? <Empty>{tr("Savat bo'sh")}</Empty> : (
            <>
              {cart.map(l => {
                const err = lineError(l), pr = l.product;
                return (
                  <View key={pr.id} style={[styles.card, { padding: 12, gap: 8 }]}>
                    <View style={kit.between}>
                      <Text style={{ flex: 1, fontWeight: "600", fontSize: 16, color: colors.text }}>{pr.name}</Text>
                      <Text style={{ fontWeight: "700", color: colors.text }}>{formatMoney(gross(l))}</Text>
                    </View>
                    <View style={kit.row}>
                      <IconButton icon="remove" label={tr("{0} kamaytirish", pr.name)} onPress={() => step(l, -1)} />
                      <TextInput accessibilityLabel={tr("{0} miqdori", pr.name)} keyboardType={isCountUnit(lineUnit(l)) ? "number-pad" : "decimal-pad"} value={l.qty} onChangeText={v => edit(pr.id, { qty: v })}
                        placeholder="0" placeholderTextColor={colors.muted} style={[styles.input, { flex: 1, minHeight: 44, textAlign: "center" }]} />
                      <IconButton icon="add" label={tr("{0} ko'paytirish", pr.name)} onPress={() => step(l, 1)} />
                      <IconButton icon="trash-outline" label={tr("{0} o'chirish", pr.name)} color={colors.danger} onPress={() => remove(pr.id)} />
                    </View>
                    {hasPack(pr) ? <Chips value={l.byPack ? "pack" : "unit"} options={[["unit", trv(pr.unit)], ["pack", `${trv(pr.packUnit)} (${formatNumber(pr.packSize!)} ${trv(pr.unit)})`]]} onChange={v => edit(pr.id, { byPack: v === "pack", qty: "1" })} />
                      : <Text style={styles.muted}>{trv(pr.unit)} × {formatMoney(pr.price)}</Text>}
                    {l.byPack ? <Text style={styles.muted}>= {formatNumber(units(l))} {trv(pr.unit)}</Text> : null}
                    {err ? <Text style={styles.error}>{err}</Text> : null}
                  </View>
                );
              })}
              <Text style={kit.heading}>{tr("To'lov")}</Text>
              <PayForm pay={pay} total={t.total} onChange={setPay} />
              <Text style={kit.heading}>{tr("Chegirma")}</Text>
              <Labeled label={tr("Butun savatga, %")} value={discount} onChange={setDiscount} keyboardType="decimal-pad" placeholder="0" />
              {promo ? (
                <View style={kit.between}>
                  <Text style={{ flex: 1, color: t.applies ? "#047857" : colors.danger }}>{tr("Promokod {0}{1}", promo.code, t.applies ? ` ${tr("qo'llandi")}` : tr(": savat {0} dan boshlab", formatMoney(promo.minOrder)))}</Text>
                  <IconButton icon="close" label={tr("Promokodni olib tashlash")} onPress={() => setPromo(null)} />
                </View>
              ) : (
                <View style={kit.row}>
                  <TextInput accessibilityLabel={tr("Promokod")} placeholder={tr("Promokod")} placeholderTextColor={colors.muted} autoCapitalize="characters" autoCorrect={false} value={promoText} onChangeText={setPromoText} style={[styles.input, { flex: 1 }]} />
                  <Small title={tr("Qo'llash")} disabled={!promoText.trim()} onPress={applyPromo} />
                </View>
              )}
              {t.discount > 0 ? <><Pair label={tr("Chegirmasiz")} value={t.subtotal} /><Pair label={tr("Chegirma")} value={-t.discount} /></> : null}
            </>
          )}
        </Sheet>
      ) : null}

      {done ? <ReceiptSheet sale={done.sale} change={done.change} title={tr("Sotildi")} done={tr("Yangi savdo")} onClose={() => setDone(null)} /> : null}
    </View>
  );
}

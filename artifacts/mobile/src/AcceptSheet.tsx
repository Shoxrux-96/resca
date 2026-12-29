import { useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";

import { acceptBody, firstChoices, pick, rowsOf, type Choice, type SupplierOrder } from "./accept";
import type { Product } from "./api";
import { kit, Small } from "./kit";
import { formatMoney, formatNumber } from "./money";
import { CATEGORIES } from "./product-form";
import { Select } from "./Select";
import { useSend } from "./session";
import { Sheet } from "./Sheet";
import { colors, styles } from "./ui";
import { tr, trv } from "./i18n";

export function AcceptSheet({ order, orders, products, onClose, onDone }: { order: SupplierOrder; orders: SupplierOrder[]; products: Product[]; onClose: () => void; onDone: () => void }) {
  const { send, busy } = useSend();
  const [choices, setChoices] = useState(() => firstChoices(order, orders, products));
  const [error, setError] = useState("");
  const set = (id: number, patch: Partial<Choice>) => setChoices(c => ({ ...c, [id]: { ...c[id], ...patch } }));
  const rows = rowsOf(order, choices, products);
  const bad = rows.find(r => r.error), fresh = rows.filter(r => !r.product).length;

  const submit = async () => {
    setError("");
    try {
      await send(`/api/retail/supplier-orders/${order.id}/accept`, acceptBody(rows));
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const accept = () => {
    const loss = rows.filter(r => r.cost !== null && r.price < r.cost).map(r => r.item.productName).join(", ");
    Alert.alert(tr("Yuk omborga qabul qilinsinmi?"), tr("{0}Kelgan tovarni sanadingizmi? Qabul qilingach ortga qaytarib bo'lmaydi.", loss ? `${tr("Diqqat, sotuv narxi tan narxidan past: {0}.", loss)}\n` : ""), [
      { text: tr("Ortga"), style: "cancel" }, { text: tr("Ha, qabul qilish"), onPress: submit },
    ]);
  };
  const field = (label: string, value: string, onChange: (v: string) => void) => (
    <View style={{ gap: 4 }}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} keyboardType="decimal-pad" value={value} onChangeText={onChange} style={styles.input} placeholder="0" placeholderTextColor={colors.muted} />
    </View>
  );

  return (
    <Sheet title={tr("Yuk xati № {0}", order.waybill?.number ?? order.id)} onClose={() => { if (!busy) onClose(); }} footer={
      <>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={kit.between}><Text style={kit.bold}>{tr("Jami")}</Text><Text style={kit.bold}>{formatMoney(order.totalAmount)}</Text></View>
        <Text style={styles.muted}>{bad ? `"${bad.item.productName}": ${bad.error}` : fresh ? tr("{0} ta yangi mahsulot ochiladi", fresh) : tr("Hammasi do'kondagi mahsulotlarga qo'shiladi")}</Text>
        <Small title={busy ? tr("Kiritilmoqda...") : tr("Omborga qabul qilish")} solid disabled={!!bad || busy} onPress={accept} />
      </>
    }>
      <Text style={styles.muted}>{tr("{0}. Har bir tovar do'kondagi qaysi mahsulot ekanini tekshiring.", order.supplierName ?? tr("Ta'minotchi"))}</Text>
      {rows.map(({ original, item, c, product, known, size, cost, price, units, mixed }, i) => (
        <View key={item.id} style={[styles.card, { gap: 8 }]}>
          <Text style={{ fontWeight: "700", fontSize: 16, color: colors.text }}>{i + 1}. {item.productName}</Text>
          <Text style={{ color: colors.text }}>{formatNumber(item.quantity)} {trv(item.unit)} × {formatNumber(item.unitPrice)} = {formatMoney(item.total)}</Text>
          {item.barcode || item.expiryDate ? <Text style={styles.muted}>{[item.barcode && tr("Kod: {0}", item.barcode), item.expiryDate && tr("Muddati: {0}", item.expiryDate.split("-").reverse().join("."))].filter(Boolean).join(" · ")}</Text> : null}
          <Text style={styles.muted}>{tr("Do'kondagi mahsulot")}</Text>
          <Select label={tr("Do'kondagi mahsulot")} value={c.productId ? String(c.productId) : "new"}
            options={[{ label: tr("+ Yangi mahsulot sifatida qo'shish"), value: "new" }, ...products.map(p => ({ label: `${p.name} (${trv(p.unit)})`, value: String(p.id) }))]}
            onChange={v => setChoices(all => ({ ...all, [item.id]: pick(original, products.find(p => String(p.id) === v)) }))} />
          {!product ? <><Text style={styles.muted}>{tr("Kategoriya *")}</Text><Select label={tr("Kategoriya")} value={c.category} options={CATEGORIES.map(x => ({ label: trv(x), value: x }))} onChange={category => set(item.id, { category })} /></> : null}
          {units ? <><Text style={styles.muted}>{tr("Qaysi birlikda kelgan")}</Text><Select label={tr("Qaysi birlikda kelgan")} value={item.unit ?? ""} options={units.map(u => ({ value: u, label: `${formatNumber(item.quantity)} ${u}${u === product!.packUnit ? ` (1 ${u} = ${formatNumber(product!.packSize!)} ${product!.unit})` : ""}` }))} onChange={unit => set(item.id, { unit })} /></> : null}
          {known === null ? field(tr("1 {0} nechta {1}? *", trv(item.unit), trv(product?.unit)), c.unitSize, unitSize => set(item.id, { unitSize })) : null}
          {field(tr("Sotuv narxi, 1 {0} uchun *", trv(product?.unit ?? item.unit)), c.price, v => set(item.id, { price: v }))}
          {mixed ? <><Text style={styles.error}>{tr("1 {0} uchun narx juda baland. Balki {1} {2} kelgandir?", trv(item.unit), formatNumber(item.quantity), trv(product!.packUnit))}</Text><Small title={tr("Ha, {0}", trv(product!.packUnit))} onPress={() => set(item.id, { unit: product!.packUnit! })} /></> : null}
          {product && size > 0 ? <Text style={{ color: colors.text }}>{tr("Omborga kiradi: {0} {1}", formatNumber(Number((item.quantity * size).toFixed(7))), trv(product.unit))}</Text> : null}
          {cost !== null ? <Text style={price > 0 && price <= cost ? styles.error : styles.muted}>{tr("Tan narxi: {0} so'm{1}", formatNumber(cost), price > 0 ? (price > cost ? tr(", foyda {0} so'm", formatNumber(price - cost)) : tr(". Sotuv narxi tan narxdan yuqori emas")) : "")}</Text> : null}
        </View>
      ))}
    </Sheet>
  );
}

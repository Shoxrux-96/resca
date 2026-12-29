import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { ApiError, request, type Product, type Session } from "./api";
import { codeInfo } from "./code-info";
import { DateField } from "./DateField";
import { num } from "./product-form";
import { Select } from "./Select";
import { Sheet } from "./Sheet";
import { Button, colors, styles } from "./ui";
import { tr, trv } from "./i18n";

const fmt = (n: number, digits = 2) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(n);
const text = (n?: number | null) => (n ? String(n) : "");

export function Receive({ session, product, code, onSaved, onClose, onExpired }: {
  session: Session;
  product: Product;
  code: string;
  onSaved: (p: Product) => void;
  onClose: () => void;
  onExpired: () => void;
}) {
  const info = codeInfo(code);
  // Sotuv narxini faqat shular o'zgartiradi (server ham tekshiradi)
  const canPrice = ["admin", "shop_admin", "warehouse_manager"].includes(session.user.role);
  const hasPack = !!product.packUnit && (product.packSize ?? 1) > 1 && !product.isScale;
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState(product.unit);
  const [cost, setCost] = useState(text(product.lastCostPrice || product.costPrice));
  const [price, setPrice] = useState(text(product.price));
  const [expiry, setExpiry] = useState(info.gs1?.expiryDate ?? "");
  const [lot, setLot] = useState(info.gs1?.lot ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Aloqa uzilib qayta bosilsa, server bu kirimni ikkinchi marta qo'shmaydi
  const [requestId] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const q = num(quantity), c = num(cost), p = num(price);
  const base = q === null ? null : hasPack && unit === product.packUnit ? q * product.packSize! : q;

  const save = async () => {
    if (!base) return setError(tr("Kelgan miqdorni yozing"));
    if (c === null) return setError(tr("Tan narxni yozing"));
    if (!p) return setError(tr("Sotuv narxini yozing"));
    setBusy(true);
    setError("");
    try {
      const saved = await request<Product>(session.server, `/api/retail/products/${product.id}/receive`, session.token, {
        quantity: base, unitCost: c, price: p, lotNumber: lot.trim() || null, expiryDate: expiry || null, requestId,
      });
      // Javobda oxirgi tan narx yo'q: keyingi kirimda shu narx tayyor tursin
      onSaved({ ...saved, lastCostPrice: c });
    } catch (e) {
      if ((e as ApiError).status === 401) return onExpired();
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, onChange: (v: string) => void, numeric = true, placeholder = "0") => (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={onChange} placeholder={placeholder}
        placeholderTextColor={colors.muted} keyboardType={numeric ? "decimal-pad" : "default"} autoCorrect={false} />
    </View>
  );

  return (
    <Sheet title={tr("Kirim: {0}", product.name)} onClose={onClose} footer={
      <>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title={tr("Saqlash")} onPress={save} loading={busy} />
        <Button title={tr("Bekor qilish")} secondary onPress={onClose} />
      </>
    }>
      <Text style={styles.muted}>{tr("Omborda: {0}", product.stock == null ? tr("yuritilmaydi") : `${fmt(product.stock, 7)} ${trv(product.unit)}`)}</Text>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
        {field(tr("Kelgan miqdor *"), quantity, setQuantity)}
        {hasPack ? (
          <View style={{ flex: 1 }}>
            <Select label={tr("Birlik")} value={unit} options={[product.unit, product.packUnit!].map(v => ({ label: trv(v), value: v }))} onChange={setUnit} />
          </View>
        ) : null}
      </View>
      {hasPack && unit === product.packUnit && base ? <Text style={styles.muted}>= {fmt(base, 7)} {trv(product.unit)}</Text> : null}
      {field(tr("Tan narx (1 {0}) *", trv(product.unit)), cost, setCost)}
      {canPrice ? field(tr("Sotuv narxi (1 {0}) *", trv(product.unit)), price, setPrice) : <Text style={styles.muted}>{tr("Sotuv narxi: {0} so'm", fmt(product.price))}</Text>}
      {p && p !== product.price ? <Text style={{ color: colors.primaryText }}>{tr("Narx {0} → {1} so'm. Eski qoldiq ham yangi narxda sotiladi.", fmt(product.price), fmt(p))}</Text> : null}
      {c && p && p < c ? <Text style={styles.error}>{tr("Sotuv narxi tan narxdan past")}</Text> : null}
      <View style={{ gap: 4 }}>
        <Text style={styles.muted}>{tr("Yaroqlilik muddati")}</Text>
        <DateField label={tr("Yaroqlilik muddati")} value={expiry} onChange={setExpiry} />
      </View>
      {field(tr("Partiya raqami"), lot, setLot, false, tr("Bo'sh qolsa avtomatik beriladi"))}
    </Sheet>
  );
}

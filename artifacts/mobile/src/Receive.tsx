import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { ApiError, request, type Product, type Session } from "./api";
import { codeInfo } from "./code-info";
import { DateField } from "./DateField";
import { num } from "./product-form";
import { Select } from "./Select";
import { Sheet } from "./Sheet";
import { Button, colors, styles } from "./ui";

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
    if (!base) return setError("Kelgan miqdorni yozing");
    if (c === null) return setError("Tan narxni yozing");
    if (!p) return setError("Sotuv narxini yozing");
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
    <Sheet title={`Kirim: ${product.name}`} onClose={onClose} footer={
      <>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Saqlash" onPress={save} loading={busy} />
        <Button title="Bekor qilish" secondary onPress={onClose} />
      </>
    }>
      <Text style={styles.muted}>Omborda: {product.stock == null ? "yuritilmaydi" : `${fmt(product.stock, 7)} ${product.unit}`}</Text>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
        {field("Kelgan miqdor *", quantity, setQuantity)}
        {hasPack ? (
          <View style={{ flex: 1 }}>
            <Select label="Birlik" value={unit} options={[product.unit, product.packUnit!].map(v => ({ label: v, value: v }))} onChange={setUnit} />
          </View>
        ) : null}
      </View>
      {hasPack && unit === product.packUnit && base ? <Text style={styles.muted}>= {fmt(base, 7)} {product.unit}</Text> : null}
      {field(`Tan narx (1 ${product.unit}) *`, cost, setCost)}
      {canPrice ? field(`Sotuv narxi (1 ${product.unit}) *`, price, setPrice) : <Text style={styles.muted}>Sotuv narxi: {fmt(product.price)} so'm</Text>}
      {p && p !== product.price ? <Text style={{ color: colors.primary }}>Narx {fmt(product.price)} → {fmt(p)} so'm. Eski qoldiq ham yangi narxda sotiladi.</Text> : null}
      {c && p && p < c ? <Text style={styles.error}>Sotuv narxi tan narxdan past</Text> : null}
      <View style={{ gap: 4 }}>
        <Text style={styles.muted}>Yaroqlilik muddati</Text>
        <DateField label="Yaroqlilik muddati" value={expiry} onChange={setExpiry} />
      </View>
      {field("Partiya raqami", lot, setLot, false, "Bo'sh qolsa avtomatik beriladi")}
    </Sheet>
  );
}

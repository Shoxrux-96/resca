// Kafe mahsulotini qo'shish va tahrirlash: tayyor mahsulot yoki masalliq. Saytdagi components/cafe-product-dialog.tsx bilan bir xil qoida
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { Field, Input, Row } from "./AddProduct";
import type { Product } from "./api";
import { byWeight, categoryName, COOKED, DISH_CATEGORIES, DISH_UNITS, GOODS, RAW_CATEGORIES, SCALE_UNITS, STOCK_UNITS, type InvItem } from "./cafe-catalog";
import { codeInfo, lookupProduct } from "./code-info";
import { CodePreview } from "./CodePreview";
import { CodeScanner } from "./CodeScanner";
import { DateField } from "./DateField";
import { Small, type IconName } from "./kit";
import { formatNumber } from "./money";
import { PhotoField, photoPath } from "./Photo";
import { barcodeToSave, num } from "./product-form";
import { findByScan } from "./scan-code";
import { Select } from "./Select";
import { useSend, useUser } from "./session";
import { Sheet } from "./Sheet";
import { isCountUnit, splitPacks } from "./stock";
import { Button, colors, styles } from "./ui";
import { tr, trv } from "./i18n";

export type Kind = "ready" | "raw";
export type Target = { product?: Product; item?: InvItem; kind?: Kind; code?: string };

export const directItem = (items: InvItem[], product: Product) => items.find(i => i.itemType === "direct" && i.name === product.name);
export function byCode(products: Product[], items: InvItem[], code: string): Target | undefined {
  const product = findByScan(products, code);
  if (product) return { product, item: directItem(items, product) };
  const item = findByScan(items, code);
  return item && { item, product: item.itemType === "direct" ? products.find(p => p.name === item.name) : undefined };
}

const text = (n?: number | null) => (n ? String(n) : "");
function fromCode(code: string) {
  const { country, gs1 } = codeInfo(code);
  return { barcode: barcodeToSave(code), ...(country && { country }), ...(gs1?.lot && { lotNumber: gs1.lot }), ...(gs1?.productionDate && { productionDate: gs1.productionDate }), ...(gs1?.expiryDate && { expiryDate: gs1.expiryDate }) };
}
function start({ product: p, item: i, kind, code = "" }: Target) {
  const from = i ?? p, size = Number(from?.packSize ?? 1), raw = i ? i.itemType !== "direct" : kind === "raw";
  const left = i ? splitPacks({ stock: i.quantity, isScale: i.isScale, packUnit: i.packUnit, packSize: size }) : null;
  return {
    kind: (raw ? "raw" : "ready") as Kind,
    counted: !raw && (!!i || !p), // tayyor mahsulot: o'zi sanaladi yoki retsepti bo'yicha masalliqlari ayiriladi
    name: from?.name ?? "", category: (p ?? i)?.category ?? "", barcode: i?.barcode ?? p?.barcode ?? "",
    isScale: p ? !!p.isScale : !!i && (!!i.isScale || (raw && byWeight(i.unit))),
    price: p ? String(p.price) : text(i?.sellPrice), costPrice: text(from?.costPrice),
    unit: from?.unit ?? (raw || !p ? "dona" : DISH_UNITS[0]), packUnit: size > 1 ? from?.packUnit ?? "" : "", packSize: String(size),
    stock: i ? String(left ? left.packs : i.quantity) : "", loose: left?.loose ? String(left.loose) : "", minQuantity: text(i?.minQuantity),
    expiryDate: from?.expiryDate ?? "", productionDate: from?.productionDate ?? "", lotNumber: from?.lotNumber ?? "", manufacturer: from?.manufacturer ?? "", country: from?.country ?? "", description: p?.description ?? "",
    ...(code ? fromCode(code) : null),
  };
}
type Form = ReturnType<typeof start>;
const sizeOf = (f: Form) => (!f.isScale && f.packUnit && (num(f.packSize) ?? 1) > 1 ? num(f.packSize)! : 1);
const totalOf = (f: Form) => Number(((num(f.stock) ?? 0) * sizeOf(f) + (sizeOf(f) > 1 ? num(f.loose) ?? 0 : 0)).toFixed(7));

export function CafeProduct({ target, products, items, onOpen, onSaved, onClose }: {
  target: Target; products: Product[]; items: InvItem[]; onOpen: (t: Target) => void; onSaved: (kind: Kind) => void; onClose: () => void;
}) {
  const { venueId, role } = useUser(), { send, busy } = useSend(), base = `/api/venues/${venueId}`;
  const { product, item } = target, editing = !!(product || item), old = product?.imageUrl ?? item?.imageUrl ?? null;
  const [form, setForm] = useState(() => start(target));
  const [photo, setPhoto] = useState(old);
  const [scanning, setScanning] = useState(false);
  const [preview, setPreview] = useState<"barcode" | "qrcode" | null>(null);
  const [error, setError] = useState("");
  const raw = form.kind === "raw", inStock = raw || form.counted;
  const set = (patch: Partial<Form>) => { setError(""); setForm(f => ({ ...f, ...patch })); };
  const reshape = (patch: Partial<Form>) => setForm(f => { const n = { ...f, ...patch }; return { ...n, unit: n.isScale ? "kg" : n.kind === "raw" || n.counted ? "dona" : DISH_UNITS[0] }; });
  // Tahrirlashda qadoq o'zgarsa ombordagi jami miqdor o'zgarmaydi, faqat yangi qadoqqa qayta bo'linadi
  const setPack = (patch: Partial<Form>) => setForm(f => {
    const next = { ...f, ...patch };
    if (!editing) return next;
    const stock = totalOf(f), split = splitPacks({ stock, isScale: next.isScale, packUnit: next.packUnit, packSize: num(next.packSize) || 1 });
    return { ...next, stock: String(split ? split.packs : stock), loose: split?.loose ? String(split.loose) : "" };
  });
  const clash = form.barcode.trim() ? byCode(products.filter(p => p.id !== product?.id), items.filter(i => i.id !== item?.id), form.barcode) : undefined;
  const taken = clash && tr("Bu kod \"{0}\" mahsulotiga yozilgan", (clash.product ?? clash.item)!.name);

  // Nomi ochiq bazadan olinadi, faqat bo'sh maydonlar to'ldiriladi
  const [code, setCode] = useState(target.code ?? "");
  useEffect(() => {
    const { gtin, valid, inStore } = codeInfo(code);
    if (!gtin || !valid || inStore) return;
    let active = true;
    lookupProduct(gtin).then(r => { if (active && r) setForm(f => ({ ...f, name: f.name || r.name || "", manufacturer: f.manufacturer || r.brand || "" })); });
    return () => { active = false; };
  }, [code]);
  // Turi kategoriyadan bilinadi (osh pishiriladi, cola tayyor olinadi); hodim o'zi tanlagan yoki kodni skanerlagan bo'lsa, tegilmaydi
  const [auto, setAuto] = useState(!target.code);
  const pickCategory = (category: string) => {
    if (!editing && !raw && auto && !form.stock && (form.counted ? COOKED : GOODS).includes(category)) reshape({ category, counted: !form.counted });
    else set({ category });
  };
  const scanned = (seen: string) => {
    setAuto(false);
    setScanning(false);
    setPreview(null);
    const found = fromCode(seen);
    if (!found.barcode) return setError(tr("Bu kod mahsulotga yozilmaydi. Shtrix-kodini skanerlang"));
    setError("");
    setForm(f => ({ ...f, ...found, ...(!editing && f.kind === "ready" && !f.counted && { counted: true, unit: f.isScale ? f.unit : "dona" }) }));
    if (!editing) setCode(seen);
  };

  const problem = () => {
    if (!form.name.trim()) return tr("Mahsulot nomini yozing");
    if (!form.category) return tr("Kategoriyani tanlang");
    if (!raw && !num(form.price)) return tr("Sotuv narxini raqam bilan yozing");
    if (inStock && [form.costPrice, form.stock, form.loose, form.minQuantity, form.packSize].some(v => v.trim() && num(v) === null)) return tr("Narx va miqdorlarni raqam bilan yozing");
    if (taken) return taken;
    if (byWeight(form.unit) && !form.isScale && form.unit !== (item ?? product)?.unit) return tr("{0} bilan sotiladigan mahsulotga ⚖ Tarozini yoqing", trv(form.unit));
    if (inStock && !form.isScale && isCountUnit(form.unit) && totalOf(form) !== item?.quantity && [num(form.stock), num(form.loose), totalOf(form)].some(v => !Number.isInteger(v ?? 0)))
      return tr("\"{0}\" kasr bo'lmaydi. Tarozida sotilsa, tarozi belgisini yoqing", trv(form.unit));
    return "";
  };
  const save = async () => {
    const wrong = problem();
    setError(wrong);
    if (wrong) return;
    const quantity = totalOf(form), untouched = item && quantity === item.quantity; // oyna ochiq turganda sotilgani qayta tiklanib qolmasin
    const common = { name: form.name.trim(), category: form.category, unit: form.unit, barcode: form.barcode.trim() || null, isScale: form.isScale };
    const store = {
      costPrice: num(form.costPrice) ?? 0, minQuantity: num(form.minQuantity) ?? 0, packUnit: form.packUnit || null, packSize: form.packUnit ? num(form.packSize) || 1 : 1,
      expiryDate: form.expiryDate || null, productionDate: form.productionDate || null, lotNumber: form.lotNumber.trim() || null, manufacturer: form.manufacturer.trim() || null, country: form.country.trim() || null,
    };
    try {
      if (raw) {
        await send(`${base}/inventory${item ? `/${item.id}` : ""}`, { ...common, ...store, itemType: "ingredient", ...(!untouched && { quantity }), ...(photo !== old && { imageUrl: photo }) }, item ? "PATCH" : "POST");
      } else {
        const done = await send<Product>(`${base}/products${product ? `/${product.id}` : ""}`, { ...common, price: num(form.price), description: form.description.trim() || null, ...(form.counted && { ...store, ...((!untouched || !product) && { stock: quantity }) }) }, product ? "PATCH" : "POST");
        // Mahsulot saqlangan: rasm o'tmasa, forma ochiq qolib ikkinchisi yozilib qolmasin
        if (photo !== (product?.imageUrl ?? null)) await send(photoPath(venueId, done.id), photo ? { image: photo } : undefined, photo ? "PUT" : "DELETE").catch((e: Error) => Alert.alert(tr("Mahsulot saqlandi, rasm yuklanmadi"), e.message));
      }
      onSaved(form.kind);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const asOptions = (list: string[], now: string, name: (v: string) => string = trv) => [...(now && !list.includes(now) ? [now] : []), ...list].map(value => ({ value, label: name(value) }));
  const units = form.isScale ? SCALE_UNITS : (inStock ? STOCK_UNITS : DISH_UNITS).filter(u => !byWeight(u));
  type Key = "name" | "price" | "costPrice" | "stock" | "loose" | "minQuantity" | "manufacturer" | "country" | "lotNumber" | "description";
  const input = (label: string, key: Key, extra: object = {}) => <Field label={label}><Input accessibilityLabel={label} value={form[key]} onChangeText={v => set({ [key]: v })} {...extra} /></Field>;
  const number = { keyboardType: "decimal-pad", placeholder: "0" }, money = { ...number, suffix: tr("so'm") };
  const date = (label: string, key: "expiryDate" | "productionDate") => <Field label={label}><DateField label={label} value={form[key]} onChange={v => set({ [key]: v })} /></Field>;
  const unit = <Field label={inStock ? tr("Birlik *") : tr("Sotuv birligi")}><Select label={tr("Birlik")} value={form.unit} options={asOptions(units, form.unit)} onChange={v => set({ unit: v })} /></Field>;

  const [more, setMore] = useState(false), packed = sizeOf(form) > 1;
  const filled = [inStock && form.packUnit, inStock && form.expiryDate, inStock && form.productionDate, inStock && form.manufacturer.trim(), inStock && form.country.trim(), inStock && form.lotNumber.trim(), !raw && form.description.trim()].filter(Boolean).length;
  const cost = input(tr("Tan narx (1 {0})", trv(form.unit)), "costPrice", money), price = input(tr("Sotuv narx *"), "price", money);

  return (
    <Sheet title={editing ? (item ?? product)!.name : tr("Yangi mahsulot")} onClose={() => { if (!busy) onClose(); }} footer={<>{error ? <Text style={styles.error}>{error}</Text> : null}<Button title={editing ? tr("Saqlash") : tr("Qo'shish")} loading={busy} onPress={save} /></>}>
      {!editing ? <Pair label={tr("Mahsulot turi")} value={form.kind} options={[["ready", tr("Tayyor mahsulotlar")], ["raw", tr("Masalliqlar")]]} onChange={kind => reshape({ kind, category: "", counted: kind === "ready" })} /> : null}

      <View style={{ flexDirection: "row", gap: 10 }}>
        <PhotoField tile side={raw ? 400 : undefined} value={photo} category={form.category} onChange={setPhoto} canRemove={role === "admin" || !old} size={104} />
        <View style={{ flex: 1, gap: 8 }}>
          <View style={[styles.input, line, taken ? { borderColor: colors.danger } : null]}>
            <TextInput style={field} accessibilityLabel={tr("Barcode")} placeholder={tr("Shtrix-kod")} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} value={form.barcode} onChangeText={barcode => { set({ barcode }); setPreview(null); }} />
            {form.barcode ? <Tool icon="eye-outline" label={tr("Barcode")} onPress={() => setPreview(preview ? null : "barcode")} /> : <Tool icon="refresh" label={tr("Generatsiya")} onPress={() => { set({ barcode: "200" + String(Date.now()).slice(-10) }); setPreview("barcode"); }} />}
            <Tool icon="barcode-outline" label={tr("Skanerlash")} solid onPress={() => setScanning(true)} />
          </View>
          <View style={[styles.input, line]}>
            <TextInput style={field} accessibilityLabel={tr("Mahsulot nomi")} placeholder={tr("Mahsulot nomi *")} placeholderTextColor={colors.muted} autoCorrect={false} value={form.name} onChangeText={name => set({ name })} />
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: form.isScale }} accessibilityLabel={tr("Tarozi")} onPress={() => reshape({ isScale: !form.isScale, packUnit: "", packSize: "1", loose: "", stock: packed ? String(totalOf(form)) : form.stock })}
              style={{ height: 36, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, justifyContent: "center", borderColor: form.isScale ? colors.primary : colors.border, backgroundColor: form.isScale ? colors.primary : colors.bg }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: form.isScale ? "#fff" : colors.text }}>{tr("⚖ Tarozi")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
      {preview && form.barcode ? (
        <Pressable accessibilityRole="button" accessibilityLabel={tr("QR code ko'rish")} onPress={() => setPreview(preview === "qrcode" ? "barcode" : "qrcode")}><CodePreview code={form.barcode} type={preview} /></Pressable>
      ) : null}
      {clash ? <View style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderColor: "#B45309" }]}><Text style={{ flex: 1, color: colors.text }}>{taken}</Text><Small title={tr("Ochish")} onPress={() => onOpen(clash)} /></View> : null}

      <Row>
        <Field label={tr("Kategoriya *")}>
          <Select label={tr("Kategoriya")} value={form.category} options={asOptions(raw ? RAW_CATEGORIES : [...new Set([...DISH_CATEGORIES, ...products.map(p => p.category)])], form.category, categoryName)} onChange={pickCategory} />
        </Field>
        {raw ? cost : editing && item ? null : (
          <Field label={tr("Qayerda tayyorlangan")}><Pair label={tr("Qayerda tayyorlangan")} value={form.counted ? "self" : "recipe"} options={[["self", tr("Tayyor")], ["recipe", tr("Oshxonada")]]} onChange={v => { setAuto(false); reshape({ counted: v === "self" }); }} /></Field>
        )}
      </Row>
      {!raw ? <Row>{price}{form.counted ? cost : unit}</Row> : null}
      {inStock ? (
        <>
          <Row>{input(tr("Miqdori{0} *", packed ? `, ${trv(form.packUnit)}` : ""), "stock", number)}{packed ? input(tr("Yana ochiq {0}", trv(form.unit)), "loose", number) : unit}{packed ? null : input(tr("Eng kami, {0}", trv(form.unit)), "minQuantity", number)}</Row>
          {packed ? <><Row>{unit}{input(tr("Eng kami, {0}", trv(form.unit)), "minQuantity", number)}</Row><Text style={styles.muted}>{tr("Jami: {0} {1}", formatNumber(totalOf(form)), trv(form.unit))}</Text></> : null}
        </>
      ) : <Text style={[styles.muted, { fontSize: 13 }]}>{tr("Retsepti va ombordan ayiriladigan masalliqlar saytdagi Mahsulotlar sahifasida yoziladi.")}</Text>}

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}>
        <Ionicons name={more ? "chevron-up" : "chevron-down"} size={18} color={colors.text} />
        <Text style={{ fontWeight: "600", fontSize: 15, color: colors.text }}>{tr("Qo'shimcha")}</Text>
        {filled ? <Text style={{ overflow: "hidden", borderRadius: 10, minWidth: 20, textAlign: "center", backgroundColor: colors.primary, color: "#fff", fontWeight: "700", fontSize: 13 }}>{filled}</Text>
          : <Text numberOfLines={1} style={[styles.muted, { flex: 1, fontSize: 13 }]}>{inStock ? tr("qadoq, muddati, ishlab chiqaruvchi") : tr("tarkibi yoki izoh")}</Text>}
      </Pressable>
      {more && inStock ? (
        <>
          {!form.isScale ? (
            <Row>
              <Field label={tr("Qadoq turi")}><Select label={tr("Qadoq turi")} value={form.packUnit} options={[{ label: tr("Qadoqsiz"), value: "" }, ...asOptions(STOCK_UNITS.filter(u => u !== form.unit), form.packUnit)]} onChange={packUnit => setPack({ packUnit, packSize: packUnit ? form.packSize : "1" })} /></Field>
              <Field label={`1 ${trv(form.packUnit) || tr("qadoq")} = ? ${trv(form.unit)}`}><Input accessibilityLabel={tr("Qadoqdagi miqdor")} keyboardType="decimal-pad" editable={!!form.packUnit} value={form.packSize} onChangeText={packSize => setPack({ packSize })} /></Field>
            </Row>
          ) : null}
          <Row>{date(tr("Ishlab chiqarilgan sana"), "productionDate")}{date(tr("Yaroqlilik muddati"), "expiryDate")}</Row>
          <Row>{input(tr("Ishlab chiqaruvchi"), "manufacturer")}{input(tr("Davlat"), "country")}</Row>
          {input(tr("Partiya raqami"), "lotNumber")}
        </>
      ) : null}
      {more && !raw ? input(tr("Tarkibi yoki izoh (mijozlarga ko'rinadi)"), "description") : null}
      {scanning ? <CodeScanner message={tr("Kamerani shtrix-kodga yoki kvadrat kodga qarating")} onCode={scanned} onClose={() => setScanning(false)} done={tr("Yopish")} /> : null}
    </Sheet>
  );
}

const line = { flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 5 } as const;
const field = { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 10 } as const;

function Tool({ icon, label, solid, onPress }: { icon: IconName; label: string; solid?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: solid ? colors.primary : colors.bg }}>
      <Ionicons name={icon} size={20} color={solid ? "#fff" : colors.text} />
    </Pressable>
  );
}

/** Ikki tugmali tanlov. */
function Pair<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: 4, padding: 4, minHeight: 48, borderRadius: 10, backgroundColor: colors.border }}>
      {options.map(([key, name]) => (
        <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: key === value }} onPress={() => { if (key !== value) onChange(key); }}
          style={{ flex: 1, borderRadius: 7, alignItems: "center", justifyContent: "center", backgroundColor: key === value ? colors.card : "transparent" }}>
          <Text numberOfLines={1} style={{ fontWeight: "600", color: key === value ? colors.primaryText : colors.text }}>{name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

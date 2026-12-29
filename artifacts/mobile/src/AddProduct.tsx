import { CameraView } from "expo-camera";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, Switch, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { ApiError, request, type Product, type Session } from "./api";
import { codeInfo, lookupProduct } from "./code-info";
import { CodeInfo } from "./CodeInfo";
import { CodePreview } from "./CodePreview";
import { DateField } from "./DateField";
import { PhotoField, photoPath } from "./Photo";
import { barcodeToSave, buildProduct, CATEGORIES, emptyForm, num, UNITS, type ProductForm } from "./product-form";
import { Select } from "./Select";
import { useSend } from "./session";
import { LIFT } from "./Sheet";
import { Button, colors, styles } from "./ui";
import { tr, trv } from "./i18n";

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const asOptions = (list: string[]) => list.map(v => ({ label: trv(v), value: v }));

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[styles.muted, { fontSize: 13 }]}>{label}</Text>
      {children}
    </View>
  );
}

export const Row = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>{children}</View>;

export function Input({ suffix, ...props }: TextInputProps & { suffix?: string }) {
  return (
    <View style={[styles.input, { flexDirection: "row", alignItems: "center", gap: 6, opacity: props.editable === false ? 0.5 : 1 }]}>
      <TextInput style={{ flex: 1, fontSize: 16, color: colors.text, paddingVertical: 10 }} placeholderTextColor={colors.muted} autoCorrect={false} {...props} />
      {suffix ? <Text style={[styles.muted, { fontSize: 12 }]}>{suffix}</Text> : null}
    </View>
  );
}

function Square({ title, label, onPress }: { title: string; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ minWidth: 46, minHeight: 48, paddingHorizontal: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: colors.text, fontSize: title.length > 1 ? 12 : 20, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

export function AddProduct({ session, code, onSaved, onCancel, onExpired }: {
  session: Session;
  code: string;
  onSaved: (p: Product) => void;
  onCancel: () => void;
  onExpired: () => void;
}) {
  const { send } = useSend();
  const [form, setForm] = useState<ProductForm>(() => {
    const info = codeInfo(code);
    return {
      ...emptyForm,
      barcode: barcodeToSave(code),
      country: info.country ?? "",
      lotNumber: info.gs1?.lot ?? "",
      productionDate: info.gs1?.productionDate ?? "",
      expiryDate: info.gs1?.expiryDate ?? "",
    };
  });
  const [photo, setPhoto] = useState<string | null>(null);
  const [second, setSecond] = useState("");
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState(false);
  const [preview, setPreview] = useState<"barcode" | "qrcode" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<ProductForm>) => setForm(f => ({ ...f, ...patch }));

  // Nom va brend ochiq bazadan: faqat bo'sh maydonlar to'ldiriladi
  useEffect(() => {
    const { gtin, valid, inStore } = codeInfo(code);
    if (!gtin || !valid || inStore) return;
    let active = true;
    lookupProduct(gtin).then(r => {
      if (!active || !r) return;
      setForm(f => ({ ...f, name: f.name || r.name || "", manufacturer: f.manufacturer || r.brand || "" }));
      setFound(true);
    });
    return () => { active = false; };
  }, [code]);

  // Qadoqda ikkinchi kod bo'lsa (masalan QR), undagi partiya va sanalar qo'shiladi
  const addSecond = (data: string) => {
    setScanning(false);
    setSecond(data);
    const info = codeInfo(data);
    setForm(f => ({
      ...f,
      barcode: f.barcode || barcodeToSave(data),
      country: f.country || info.country || "",
      lotNumber: info.gs1?.lot ?? f.lotNumber,
      productionDate: info.gs1?.productionDate ?? f.productionDate,
      expiryDate: info.gs1?.expiryDate ?? f.expiryDate,
    }));
  };
  const firstGtin = codeInfo(code).gtin, secondGtin = second ? codeInfo(second).gtin : null;
  const mismatch = !!firstGtin && !!secondGtin && firstGtin !== secondGtin;

  const cost = num(form.costPrice), price = num(form.price), packPrice = num(form.packPrice);
  const profit = cost && price && price > cost ? price - cost : null;

  const save = async () => {
    const built = buildProduct(form);
    if (!built.product) return setError(built.error);
    setBusy(true);
    setError("");
    const path = `/api/venues/${session.user.venueId}/products`;
    try {
      // Bir kod ikki mahsulotga yozilmasin (aloqa uzilib qayta bosilganda ham)
      const barcode = built.product.barcode;
      if (barcode) {
        const same = (await request<Product[]>(session.server, path, session.token)).find(p => p.barcode === barcode);
        if (same) return setError(tr("Bu kod \"{0}\" mahsulotiga yozilgan", same.name));
      }
      const saved = await send<Product>(path, built.product);
      // Mahsulot saqlangan: rasm yuklanmasa forma ochiq qolib, ikkinchi mahsulot yozilib qolmasin
      onSaved(!photo ? saved : await send<Product>(photoPath(session.user.venueId, saved.id), { image: photo }, "PUT").catch((e: Error) => {
        Alert.alert(tr("Mahsulot saqlandi, rasm yuklanmadi"), tr("{0}\nMahsulotlar ro'yxatidan qayta qo'yishingiz mumkin.", e.message));
        return saved;
      }));
    } catch (e) {
      if ((e as ApiError).status === 401) return onExpired();
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onCancel}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.primary }} edges={["top"]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14 }}>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>{tr("📦 Yangi mahsulot")}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Yopish")} hitSlop={12} onPress={onCancel}>
              <Text style={{ color: "#fff", fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={LIFT}>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
              {code ? <View style={styles.card}><CodeInfo code={code} /></View> : null}
              {second ? <View style={styles.card}><CodeInfo code={second} /></View> : null}
              {mismatch ? <Text style={[styles.error, { fontWeight: "700" }]}>{tr("⚠ Ikki kod boshqa-boshqa mahsulotniki. Qadoqni tekshiring.")}</Text> : null}
              {scanning ? (
                <View style={{ height: 260, borderRadius: 14, overflow: "hidden", backgroundColor: "#000" }}>
                  <CameraView
                    style={{ flex: 1 }}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ["datamatrix", "qr", "ean13", "ean8", "upc_a", "upc_e", "code128"] }}
                    onBarcodeScanned={({ data }) => { if (data !== code) addSecond(data); }}
                  />
                </View>
              ) : null}
              <Button title={scanning ? tr("Kamerani yopish") : tr("Ikkinchi kodni skanerlash (QR)")} secondary onPress={() => setScanning(v => !v)} />
              {found ? <Text style={[styles.muted, { fontSize: 12 }]}>{tr("Nomi/brend Open Food Facts ochiq bazasidan olindi, qadoq bilan solishtiring.")}</Text> : null}
              <Field label={tr("Rasmi (ixtiyoriy)")}>
                <PhotoField value={photo} category={form.category} onChange={setPhoto} />
              </Field>
              <Row>
                <Field label={tr("Mahsulot nomi *")}>
                  <Input accessibilityLabel={tr("Mahsulot nomi")} placeholder={tr("Masalan: Coca-Cola 1.5L")} value={form.name} onChangeText={name => set({ name })} />
                </Field>
                <View style={{ alignItems: "center" }}>
                  <Text style={[styles.muted, { fontSize: 13 }]}>{tr("⚖ Tarozi")}</Text>
                  <View style={{ minHeight: 48, justifyContent: "center" }}>
                    <Switch accessibilityLabel={tr("Tarozi")} value={form.isScale} onValueChange={isScale => set({ isScale })} trackColor={{ true: colors.primary }} />
                  </View>
                </View>
              </Row>

              <Field label={tr("Kategoriya *")}>
                <Select label={tr("Kategoriya")} value={form.category} options={asOptions(CATEGORIES)} onChange={category => set({ category })} />
              </Field>
              <Field label={tr("Yaroqlilik muddati")}>
                <DateField label={tr("Yaroqlilik muddati")} value={form.expiryDate} onChange={expiryDate => set({ expiryDate })} />
              </Field>
              <Field label={tr("Ishlab chiqaruvchi")}>
                <Input accessibilityLabel={tr("Ishlab chiqaruvchi")} placeholder={tr("Kompaniya yoki brend")} value={form.manufacturer} onChangeText={manufacturer => set({ manufacturer })} />
              </Field>
              <Field label={tr("Davlat")}>
                <Input accessibilityLabel={tr("Davlat")} placeholder={tr("Ishlab chiqarilgan davlat")} value={form.country} onChangeText={country => set({ country })} />
              </Field>
              <Row>
                <Field label={tr("Ishlab chiqarilgan sana")}>
                  <DateField label={tr("Ishlab chiqarilgan sana")} value={form.productionDate} onChange={productionDate => set({ productionDate })} />
                </Field>
                <Field label={tr("Partiya raqami")}>
                  <Input accessibilityLabel={tr("Partiya raqami")} value={form.lotNumber} onChangeText={lotNumber => set({ lotNumber })} />
                </Field>
              </Row>

              <Row>
                <Field label={tr("Tan narx *")}>
                  <Input accessibilityLabel={tr("Tan narx")} placeholder="0" keyboardType="decimal-pad" suffix={tr("so'm")} value={form.costPrice} onChangeText={costPrice => set({ costPrice })} />
                </Field>
                <Field label={tr("Sotuv narx *")}>
                  <Input accessibilityLabel={tr("Sotuv narx")} placeholder="0" keyboardType="decimal-pad" suffix={tr("so'm")} value={form.price} onChangeText={v => set({ price: v })} />
                </Field>
              </Row>
              {profit !== null ? <Text style={{ color: "#047857" }}>{tr("Foyda: {0} so'm ({1}%)", fmt(profit), fmt((profit / cost!) * 100))}</Text> : null}

              <Row>
                <Field label={tr("Miqdori")}>
                  <Input accessibilityLabel={tr("Miqdori")} placeholder="0" keyboardType="decimal-pad" value={form.stock} onChangeText={stock => set({ stock })} />
                </Field>
                <Field label={tr("Birlik *")}>
                  <Select label={tr("Birlik")} value={form.unit} options={asOptions(UNITS)} onChange={unit => set({ unit })} />
                </Field>
              </Row>

              <Field label={tr("Qadoq turi")}>
                <Select
                  label={tr("Qadoq turi")}
                  value={form.packUnit}
                  options={[{ label: tr("Qadoqsiz"), value: "" }, ...asOptions(UNITS)]}
                  onChange={packUnit => set({ packUnit, packSize: packUnit ? form.packSize || "1" : "" })}
                />
              </Field>
              <Row>
                <Field label={`1 ${trv(form.packUnit) || tr("qadoq")} = ? ${trv(form.unit)}`}>
                  <Input accessibilityLabel={tr("Qadoqdagi miqdor")} placeholder="6" keyboardType="decimal-pad" editable={!!form.packUnit} value={form.packSize} onChangeText={packSize => set({ packSize })} />
                </Field>
                <Field label={tr("Qadoq narxi")}>
                  <Input accessibilityLabel={tr("Qadoq narxi")} placeholder="0" keyboardType="decimal-pad" editable={!!form.packUnit} value={form.packPrice} onChangeText={v => set({ packPrice: v })} />
                </Field>
              </Row>
              {form.packUnit && form.packSize ? (
                <Text style={{ color: colors.primaryText }}>
                  {tr("1 {0} = {1} {2}{3}. Bloklab ham donalab ham sotish mumkin.", trv(form.packUnit), form.packSize, trv(form.unit), packPrice ? tr(", qadoq narxi: {0} so'm", fmt(packPrice)) : "")}
                </Text>
              ) : null}

              <Field label={tr("Barcode / QR code")}>
                <Row>
                  <View style={{ flex: 1 }}>
                    <Input accessibilityLabel={tr("Barcode")} placeholder={tr("Shtrix kod yoki QR")} autoCapitalize="none" value={form.barcode} onChangeText={barcode => { set({ barcode }); setPreview(null); }} />
                  </View>
                  <Square title="↻" label={tr("Generatsiya")} onPress={() => { set({ barcode: "200" + String(Date.now()).slice(-10) }); setPreview(null); }} />
                  {form.barcode ? (
                    <>
                      <Square title="▮▯▮" label={tr("Barcode ko'rish")} onPress={() => setPreview("barcode")} />
                      <Square title={tr("QR")} label={tr("QR code ko'rish")} onPress={() => setPreview("qrcode")} />
                    </>
                  ) : null}
                </Row>
                <Text style={[styles.muted, { fontSize: 12 }]}>{tr("Barcode mavjud bo'lmagan mahsulotlarga ↻ tugmasi orqali barcode generatsiya qilinadi")}</Text>
              </Field>
              {preview && form.barcode ? <CodePreview code={form.barcode} type={preview} /> : null}

              <Field label={tr("Tavsif (onlayn do'kon va botda mijozga ko'rinadi)")}>
                <Input accessibilityLabel={tr("Tavsif")} placeholder={tr("Qo'shimcha ma'lumot")} value={form.description} onChangeText={description => set({ description })} />
              </Field>
            </ScrollView>

            <SafeAreaView edges={["bottom"]} style={{ padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
              {error ? <Text style={styles.error}>{error}</Text> : <Text style={[styles.muted, { fontSize: 12 }]}>{tr("* — majburiy maydonlar")}</Text>}
              <Row>
                <View style={{ flex: 1 }}><Button title={tr("Bekor qilish")} secondary onPress={onCancel} /></View>
                <View style={{ flex: 1 }}><Button title={tr("Saqlash")} onPress={save} loading={busy} /></View>
              </Row>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

import { CameraView } from "expo-camera";
import { useEffect, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Switch, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { ApiError, request, type Product, type Session } from "./api";
import { codeInfo, lookupProduct } from "./code-info";
import { CodeInfo } from "./CodeInfo";
import { CodePreview } from "./CodePreview";
import { DateField } from "./DateField";
import { barcodeToSave, buildProduct, CATEGORIES, emptyForm, num, UNITS, type ProductForm } from "./product-form";
import { Select } from "./Select";
import { Button, colors, styles } from "./ui";

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
const asOptions = (list: string[]) => list.map(v => ({ label: v, value: v }));

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[styles.muted, { fontSize: 13 }]}>{label}</Text>
      {children}
    </View>
  );
}

const Row = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>{children}</View>;

function Input({ suffix, ...props }: TextInputProps & { suffix?: string }) {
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
        if (same) return setError(`Bu kod "${same.name}" mahsulotiga yozilgan`);
      }
      onSaved(await request<Product>(session.server, path, session.token, built.product));
    } catch (e) {
      if ((e as ApiError).status === 401) return onExpired();
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onCancel}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.primary }} edges={["top"]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14 }}>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>📦  Yangi mahsulot</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Yopish" hitSlop={12} onPress={onCancel}>
              <Text style={{ color: "#fff", fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior="padding">
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
              <View style={styles.card}><CodeInfo code={code} /></View>
              {second ? <View style={styles.card}><CodeInfo code={second} /></View> : null}
              {mismatch ? <Text style={[styles.error, { fontWeight: "700" }]}>⚠ Ikki kod boshqa-boshqa mahsulotniki. Qadoqni tekshiring.</Text> : null}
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
              <Button title={scanning ? "Kamerani yopish" : "Ikkinchi kodni skanerlash (QR)"} secondary onPress={() => setScanning(v => !v)} />
              {found ? <Text style={[styles.muted, { fontSize: 12 }]}>Nomi/brend Open Food Facts ochiq bazasidan olindi, qadoq bilan solishtiring.</Text> : null}
              <Row>
                <Field label="Mahsulot nomi *">
                  <Input accessibilityLabel="Mahsulot nomi" placeholder="Masalan: Coca-Cola 1.5L" value={form.name} onChangeText={name => set({ name })} />
                </Field>
                <View style={{ alignItems: "center" }}>
                  <Text style={[styles.muted, { fontSize: 13 }]}>⚖ Tarozi</Text>
                  <View style={{ minHeight: 48, justifyContent: "center" }}>
                    <Switch accessibilityLabel="Tarozi" value={form.isScale} onValueChange={isScale => set({ isScale })} trackColor={{ true: colors.primary }} />
                  </View>
                </View>
              </Row>

              <Field label="Kategoriya *">
                <Select label="Kategoriya" value={form.category} options={asOptions(CATEGORIES)} onChange={category => set({ category })} />
              </Field>
              <Field label="Yaroqlilik muddati">
                <DateField label="Yaroqlilik muddati" value={form.expiryDate} onChange={expiryDate => set({ expiryDate })} />
              </Field>
              <Field label="Ishlab chiqaruvchi">
                <Input accessibilityLabel="Ishlab chiqaruvchi" placeholder="Kompaniya yoki brend" value={form.manufacturer} onChangeText={manufacturer => set({ manufacturer })} />
              </Field>
              <Field label="Davlat">
                <Input accessibilityLabel="Davlat" placeholder="Ishlab chiqarilgan davlat" value={form.country} onChangeText={country => set({ country })} />
              </Field>
              <Row>
                <Field label="Ishlab chiqarilgan sana">
                  <DateField label="Ishlab chiqarilgan sana" value={form.productionDate} onChange={productionDate => set({ productionDate })} />
                </Field>
                <Field label="Partiya raqami">
                  <Input accessibilityLabel="Partiya raqami" value={form.lotNumber} onChangeText={lotNumber => set({ lotNumber })} />
                </Field>
              </Row>

              <Row>
                <Field label="Tan narx *">
                  <Input accessibilityLabel="Tan narx" placeholder="0" keyboardType="decimal-pad" suffix="so'm" value={form.costPrice} onChangeText={costPrice => set({ costPrice })} />
                </Field>
                <Field label="Sotuv narx *">
                  <Input accessibilityLabel="Sotuv narx" placeholder="0" keyboardType="decimal-pad" suffix="so'm" value={form.price} onChangeText={v => set({ price: v })} />
                </Field>
              </Row>
              {profit !== null ? <Text style={{ color: "#047857" }}>Foyda: {fmt(profit)} so'm ({fmt((profit / cost!) * 100)}%)</Text> : null}

              <Row>
                <Field label="Miqdori">
                  <Input accessibilityLabel="Miqdori" placeholder="0" keyboardType="decimal-pad" value={form.stock} onChangeText={stock => set({ stock })} />
                </Field>
                <Field label="Birlik *">
                  <Select label="Birlik" value={form.unit} options={asOptions(UNITS)} onChange={unit => set({ unit })} />
                </Field>
              </Row>

              <Field label="Qadoq turi">
                <Select
                  label="Qadoq turi"
                  value={form.packUnit}
                  options={[{ label: "Qadoqsiz", value: "" }, ...asOptions(UNITS)]}
                  onChange={packUnit => set({ packUnit, packSize: packUnit ? form.packSize || "1" : "" })}
                />
              </Field>
              <Row>
                <Field label={`1 ${form.packUnit || "qadoq"} = ? ${form.unit}`}>
                  <Input accessibilityLabel="Qadoqdagi miqdor" placeholder="6" keyboardType="decimal-pad" editable={!!form.packUnit} value={form.packSize} onChangeText={packSize => set({ packSize })} />
                </Field>
                <Field label="Qadoq narxi">
                  <Input accessibilityLabel="Qadoq narxi" placeholder="0" keyboardType="decimal-pad" editable={!!form.packUnit} value={form.packPrice} onChangeText={v => set({ packPrice: v })} />
                </Field>
              </Row>
              {form.packUnit && form.packSize ? (
                <Text style={{ color: colors.primary }}>
                  1 {form.packUnit} = {form.packSize} {form.unit}{packPrice ? `, qadoq narxi: ${fmt(packPrice)} so'm` : ""}. Bloklab ham donalab ham sotish mumkin.
                </Text>
              ) : null}

              <Field label="Barcode / QR code">
                <Row>
                  <View style={{ flex: 1 }}>
                    <Input accessibilityLabel="Barcode" placeholder="Shtrix kod yoki QR" autoCapitalize="none" value={form.barcode} onChangeText={barcode => { set({ barcode }); setPreview(null); }} />
                  </View>
                  <Square title="↻" label="Generatsiya" onPress={() => { set({ barcode: "200" + String(Date.now()).slice(-10) }); setPreview(null); }} />
                  {form.barcode ? (
                    <>
                      <Square title="▮▯▮" label="Barcode ko'rish" onPress={() => setPreview("barcode")} />
                      <Square title="QR" label="QR code ko'rish" onPress={() => setPreview("qrcode")} />
                    </>
                  ) : null}
                </Row>
                <Text style={[styles.muted, { fontSize: 12 }]}>Barcode mavjud bo'lmagan mahsulotlarga ↻ tugmasi orqali barcode generatsiya qilinadi</Text>
              </Field>
              {preview && form.barcode ? <CodePreview code={form.barcode} type={preview} /> : null}

              <Field label="Tavsif">
                <Input accessibilityLabel="Tavsif" placeholder="Qo'shimcha ma'lumot" value={form.description} onChangeText={description => set({ description })} />
              </Field>
            </ScrollView>

            <SafeAreaView edges={["bottom"]} style={{ padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
              {error ? <Text style={styles.error}>{error}</Text> : <Text style={[styles.muted, { fontSize: 12 }]}>* — majburiy maydonlar</Text>}
              <Row>
                <View style={{ flex: 1 }}><Button title="Bekor qilish" secondary onPress={onCancel} /></View>
                <View style={{ flex: 1 }}><Button title="Saqlash" onPress={save} loading={busy} /></View>
              </Row>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

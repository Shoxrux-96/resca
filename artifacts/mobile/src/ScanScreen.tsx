import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, Text, Vibration, View } from "react-native";

import { AddProduct } from "./AddProduct";
import { Batches } from "./Batches";
import { Receive } from "./Receive";
import { CodeInfo } from "./CodeInfo";
import { ApiError, request, type Product, type Session } from "./api";
import { useLive } from "./live";
import { findByScan } from "./scan-code";
import { Button, colors, styles } from "./ui";

// Saytdagi qoida bilan bir xil (server: permissions.py). Partiyalarda foyda ko'rinadi, shuning uchun hammaga ochilmaydi
const BATCH_ROLES = ["admin", "shop_admin", "warehouse_manager"];
const STOCK_ROLES = [...BATCH_ROLES, "shop_kassir", "shop_worker", "warehouse_delivery"];

type Result = { code: string; product?: Product; error?: string };

const fmt = (n: number, digits = 2) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(n);

export function ScanScreen({ session, onBack, onExpired }: { session: Session; onBack: () => void; onExpired: () => void }) {
  const [permission, askPermission] = useCameraPermissions();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  // Kamera bitta kodni soniyasiga ko'p marta beradi: natija yopilguncha keyingisi qabul qilinmaydi
  const busy = useRef(false);
  const [adding, setAdding] = useState(false);
  const [panel, setPanel] = useState<"receive" | "batches" | null>(null);
  const canStock = STOCK_ROLES.includes(session.user.role);

  const onScanned = async ({ data }: BarcodeScanningResult) => {
    if (busy.current) return;
    busy.current = true;
    Vibration.vibrate(80);
    setLoading(true);
    try {
      // Har safar qaytadan olinadi: narx va qoldiq hozirgi holatda bo'lsin
      const products = await request<Product[]>(session.server, `/api/venues/${session.user.venueId}/products`, session.token);
      const product = findByScan(products, data);
      setResult({ code: data, product });
      Haptics.notificationAsync(product ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    } catch (e) {
      if ((e as ApiError).status === 401) return onExpired();
      setResult({ code: data, error: (e as ApiError).message });
    } finally {
      setLoading(false);
    }
  };

  // Saytda narx yoki qoldiq o'zgarsa, ekrandagi mahsulot ham yangilanadi
  useLive(session.server, session.token, async () => {
    if (!result) return;
    try {
      const products = await request<Product[]>(session.server, `/api/venues/${session.user.venueId}/products`, session.token);
      setResult(r => (r && r.code === result.code ? { code: r.code, product: findByScan(products, r.code) } : r));
    } catch {
      // keyingi signal yoki skanerlashda yangilanadi
    }
  });

  const again = () => {
    setResult(null);
    busy.current = false;
  };

  if (!permission) return <View style={styles.screen} />;
  if (!permission.granted) {
    return (
      <View style={[styles.screen, { justifyContent: "center" }]}>
        <Text style={styles.title}>Kameraga ruxsat kerak</Text>
        <Text style={styles.muted}>Shtrix-kodni skanerlash uchun kameradan foydalaniladi.</Text>
        <Button title="Ruxsat berish" onPress={permission.canAskAgain ? askPermission : () => Linking.openSettings()} />
        <Button title="Orqaga" secondary onPress={onBack} />
      </View>
    );
  }

  const p = result?.product;
  return (
    <View style={styles.screen}>
      {adding && result ? (
        <AddProduct
          session={session}
          code={result.code}
          onSaved={product => { setResult({ code: result.code, product }); setAdding(false); }}
          onCancel={() => setAdding(false)}
          onExpired={onExpired}
        />
      ) : null}
      {panel === "receive" && p && result ? (
        <Receive
          session={session}
          product={p}
          code={result.code}
          onSaved={product => { setResult({ code: result.code, product }); setPanel(null); }}
          onClose={() => setPanel(null)}
          onExpired={onExpired}
        />
      ) : null}
      {panel === "batches" && p ? <Batches session={session} product={p} onClose={() => setPanel(null)} onExpired={onExpired} /> : null}
      <View style={{ flex: 1, borderRadius: 14, overflow: "hidden", backgroundColor: "#000" }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "itf14", "datamatrix", "qr"] }}
          onBarcodeScanned={result || loading ? undefined : onScanned}
        />
      </View>
      <ScrollView style={{ flexGrow: 0, maxHeight: "50%" }} contentContainerStyle={styles.card}>
        {loading ? <ActivityIndicator color={colors.primary} />
          : !result ? <Text style={styles.muted}>Kamerani shtrix-kodga yoki kvadrat kodga qarating</Text>
          : result.error ? <Text style={styles.error}>{result.error}</Text>
          : p ? (
            <>
              <Text style={styles.title}>{p.name}</Text>
              <Text style={{ fontSize: 22, fontWeight: "700", color: colors.primary }}>{fmt(p.price)} so'm</Text>
              <Text style={{ color: colors.text }}>Qoldiq: {p.stock == null ? "yuritilmaydi" : `${fmt(p.stock, 7)} ${p.unit}`}</Text>
              <Text style={styles.muted}>{[p.category, p.manufacturer, p.country].filter(Boolean).join(" · ")}</Text>
              <CodeInfo code={result.code} />
            </>
          ) : (
            <>
              <Text style={styles.error}>Mahsulot topilmadi</Text>
              <CodeInfo code={result.code} />
            </>
          )}
      </ScrollView>
      {p && canStock ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="Kirim" onPress={() => setPanel("receive")} /></View>
          {BATCH_ROLES.includes(session.user.role) ? <View style={{ flex: 1 }}><Button title="Partiyalar" secondary onPress={() => setPanel("batches")} /></View> : null}
        </View>
      ) : null}
      {result && !result.error && !p ? <Button title="Yangi mahsulot qo'shish" onPress={() => setAdding(true)} /> : null}
      {result ? <Button title="Yana skanerlash" secondary onPress={again} /> : null}
      <Button title="Orqaga" secondary onPress={onBack} />
    </View>
  );
}

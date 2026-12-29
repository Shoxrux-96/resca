import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef } from "react";
import { Linking, Modal, Text, Vibration, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { Button, colors, styles } from "./ui";
import { tr } from "./i18n";

/** Ketma-ket skanerlash: har kod onCode'ga beriladi, message esa oxirgi natijani ko'rsatadi. */
export function CodeScanner({ message, bad, onCode, onClose, done = tr("Tayyor") }: { message: string; bad?: boolean; onCode: (code: string) => void; onClose: () => void; done?: string }) {
  const [permission, ask] = useCameraPermissions();
  const last = useRef({ code: "", at: 0 });
  const first = permission?.status === "undetermined";
  useEffect(() => { if (first) ask(); }, [first, ask]);

  const scanned = (code: string) => {
    const now = Date.now(), l = last.current;
    // Kamera bitta kodni soniyasiga ko'p marta beradi. Kod kadrda turgancha qayta qo'shilmaydi
    const repeat = l.code === code && now - l.at < 1500;
    if (repeat || now - l.at < 500) { if (l.code === code) l.at = now; return; }
    last.current = { code, at: now };
    Vibration.vibrate(80);
    onCode(code);
  };

  return (
    <Modal visible statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }}>
          <View style={{ flex: 1, justifyContent: "center" }}>
            {permission?.granted ? (
              <CameraView style={{ flex: 1 }} facing="back" onBarcodeScanned={({ data }) => scanned(data)}
                barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "itf14", "datamatrix", "qr"] }} />
            ) : permission ? (
              <View style={{ padding: 24, gap: 12 }}>
                <Text style={{ color: "#fff", fontSize: 18, textAlign: "center" }}>{tr("Skanerlash uchun kameraga ruxsat kerak")}</Text>
                <Button title={tr("Ruxsat berish")} onPress={permission.canAskAgain ? ask : () => Linking.openSettings()} />
              </View>
            ) : null}
          </View>
          <View style={{ backgroundColor: colors.card, padding: 16, gap: 12 }}>
            <Text accessibilityLiveRegion="polite" style={[{ fontSize: 16, fontWeight: "600", color: colors.text }, bad && styles.error]}>{message}</Text>
            <Button title={done} onPress={onClose} />
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

// Mahsulot rasmi: ko'rsatish, kamera yoki galereyadan olish va yuklash. Rasm majburiy emas
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Alert, Image, Linking, Pressable, Text, View } from "react-native";

import type { Product } from "./api";
import { categoryIcon } from "./category-icon";
import { Small } from "./kit";
import { useSend, useSession, useUser } from "./session";
import { Sheet } from "./Sheet";
import { Button, colors, styles } from "./ui";
import { tr } from "./i18n";

const SIDE = 900, LIMIT = 600_000; // serverdagi chegara 700 KB
const CAFE = ["admin", "kassir", "waiter", "oshpaz", "dastavkachi"];

/** Rasm, u bo'lmasa kategoriya belgisi (saytdagi va botdagi bilan bir xil). `url` serverdagi manzil yoki yangi tanlangan rasm. */
export function Photo({ url, category, size, contain }: { url: string | null | undefined; category: string; size: number; contain?: boolean }) {
  const { session } = useSession();
  const [broken, setBroken] = useState<string | null>(null);
  const box = { width: size, height: size, borderRadius: Math.min(16, size * 0.2) };
  if (url && broken !== url) {
    const uri = url.startsWith("/") ? (session?.server ?? "").replace(/\/+$/, "") + url : url;
    return <Image source={{ uri }} onError={() => setBroken(url)} resizeMode={contain ? "contain" : "cover"} style={[box, { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border }]} />;
  }
  const icon = categoryIcon(category, CAFE.includes(session?.user.role ?? ""));
  return <View style={[box, { backgroundColor: icon.color, alignItems: "center", justifyContent: "center" }]}><Text style={{ fontSize: size * 0.48 }}>{icon.emoji}</Text></View>;
}

/** Telefon kamerasining bir necha MB rasmini 100-200 KB qilib kichraytiradi. */
async function shrink(a: ImagePicker.ImagePickerAsset, side: number): Promise<string> {
  const context = ImageManipulator.manipulate(a.uri);
  if (Math.max(a.width, a.height) > side) context.resize(a.width >= a.height ? { width: side } : { height: side });
  const image = await context.renderAsync();
  for (const compress of [0.82, 0.65, 0.45]) {
    const { base64 } = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
    if (base64 && base64.length * 0.75 <= LIMIT) return ("data:image/jpeg;base64," + base64);
  }
  throw new Error(tr("Rasm juda katta. Boshqasini tanlang"));
}

async function pick(from: "camera" | "gallery", side: number): Promise<string | null> {
  if (from === "camera") {
    const { granted, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      Alert.alert(tr("Kameraga ruxsat yo'q"), tr("Rasmga olish uchun kameraga ruxsat bering."), canAskAgain ? undefined
        : [{ text: tr("Yopish"), style: "cancel" }, { text: tr("Sozlamalar"), onPress: () => { Linking.openSettings().catch(() => {}); } }]);
      return null;
    }
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, quality: 1 };
  const result = await (from === "camera" ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  return result.canceled || !result.assets[0] ? null : shrink(result.assets[0], side);
}

export function PhotoField({ value, category, onChange, canRemove = true, size = 92, side = SIDE, tile }: { value: string | null; category: string; onChange: (image: string | null) => void; canRemove?: boolean; size?: number; /** Faqat katakcha: bosilganda nima qilish so'raladi */ tile?: boolean; /** Saqlanadigan rasmning uzun tomoni, pikselda */ side?: number }) {
  const [busy, setBusy] = useState(false);
  const take = async (from: "camera" | "gallery") => {
    setBusy(true);
    try {
      const image = await pick(from, side);
      if (image) onChange(image);
    } catch (e) {
      Alert.alert(tr("Rasm olinmadi"), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (tile) {
    const ask = () => Alert.alert(tr("Mahsulot rasmi"), undefined, [
      ...(value && canRemove ? [{ text: tr("Olib tashlash"), style: "destructive" as const, onPress: () => onChange(null) }] : []),
      { text: tr("Galereyadan"), onPress: () => { take("gallery"); } },
      { text: tr("Rasmga olish"), onPress: () => { take("camera"); } },
    ], { cancelable: true });
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={tr("Mahsulot rasmi")} disabled={busy} onPress={ask} style={{ width: size, height: size, borderRadius: 16, overflow: "hidden", opacity: busy ? 0.5 : 1 }}>
        <Photo url={value} category={category} size={size} />
        <Text style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingVertical: 3, textAlign: "center", fontSize: 12, fontWeight: "600", color: "#fff", backgroundColor: "rgba(0,0,0,0.6)" }}>{tr("Rasm")}</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ flexDirection: size > 120 ? "column" : "row", alignItems: "center", gap: 12 }}>
      <Photo url={value} category={category} size={size} contain={size > 120} />
      <View style={size > 120 ? { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 } : { flex: 1, gap: 8 }}>
        <Small title={tr("Rasmga olish")} icon="camera-outline" disabled={busy} onPress={() => take("camera")} />
        <Small title={tr("Galereyadan")} icon="images-outline" disabled={busy} onPress={() => take("gallery")} />
        {value && canRemove ? <Small title={tr("Olib tashlash")} icon="trash-outline" danger disabled={busy} onPress={() => onChange(null)} /> : null}
      </View>
    </View>
  );
}

export const photoPath = (venueId: number | null, productId: number) => `/api/venues/${venueId}/products/${productId}/image`;

export function PhotoSheet({ product, onSaved, onClose }: { product: Product; onSaved: () => void; onClose: () => void }) {
  const { venueId, role } = useUser(), { send, busy } = useSend();
  const old = product.imageUrl ?? null;
  const [image, setImage] = useState(old);
  const [error, setError] = useState("");
  const save = async () => {
    setError("");
    try {
      await send(photoPath(venueId, product.id), image ? { image } : undefined, image ? "PUT" : "DELETE");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Sheet title={product.name} onClose={onClose} footer={
      <>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {image !== old ? <Button title={tr("Saqlash")} loading={busy} onPress={save} /> : <Text style={[styles.muted, { textAlign: "center", paddingVertical: 12 }]}>{tr("Rasmga oling yoki galereyadan tanlang")}</Text>}
      </>
    }>
      <PhotoField value={image} category={product.category} onChange={setImage} canRemove={role === "shop_admin" || role === "admin" || !old} size={280} />
      <Text style={[styles.muted, { textAlign: "center" }]}>{tr("Rasm onlayn do'kon va Telegram botda mijozlarga ko'rinadi.")}</Text>
    </Sheet>
  );
}

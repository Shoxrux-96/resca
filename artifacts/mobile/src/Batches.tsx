import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { ApiError, request, type Product, type Session } from "./api";
import { useLive } from "./live";
import { Sheet } from "./Sheet";
import { colors, styles } from "./ui";

type Batch = {
  id: number; lotNumber: string; createdAt: string; expiryDate: string | null;
  quantity: number; remaining: number; unitCost: number | null; soldQuantity: number; revenue: number; profit: number | null;
};

const fmt = (n: number, digits = 2) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(n);
const date = (d: string) => new Date(d).toLocaleDateString("ru-RU");

export function Batches({ session, product, onClose, onExpired }: { session: Session; product: Product; onClose: () => void; onExpired: () => void }) {
  const [batches, setBatches] = useState<Batch[]>();
  const [error, setError] = useState("");

  const load = async () => {
    try {
      setBatches(await request<Batch[]>(session.server, `/api/retail/products/${product.id}/batches`, session.token));
      setError("");
    } catch (e) {
      if ((e as ApiError).status === 401) return onExpired();
      setError((e as ApiError).message);
    }
  };
  useEffect(() => { load(); }, [product.id]);
  useLive(session.server, session.token, load);

  const selling = batches?.find(b => b.remaining > 0)?.id;
  return (
    <Sheet title={`Partiyalar: ${product.name}`} onClose={onClose}>
      {error ? <Text style={styles.error}>{error}</Text>
        : !batches ? <ActivityIndicator color={colors.primary} />
        : !batches.length ? <Text style={styles.muted}>Partiya yo'q</Text>
        : batches.map(b => (
          <View key={b.id} style={[styles.card, b.remaining <= 0 && { opacity: 0.6 }]}>
            <Text style={{ fontWeight: "700", fontSize: 16, color: colors.text }}>{b.lotNumber}{b.id === selling ? "  · hozir sotilmoqda" : b.remaining <= 0 ? "  · tugagan" : ""}</Text>
            <Text style={styles.muted}>Kelgan: {date(b.createdAt)}{b.expiryDate ? ` · muddati ${date(b.expiryDate)}` : ""}</Text>
            <Text style={{ color: colors.text }}>Qoldiq: {fmt(b.remaining, 7)} / {fmt(b.quantity, 7)} {product.unit}</Text>
            <Text style={{ color: colors.text }}>Tan narx: {b.unitCost == null ? "kiritilmagan" : `${fmt(b.unitCost)} so'm`}</Text>
            <Text style={{ color: colors.text }}>Sotildi: {fmt(b.soldQuantity, 7)} {product.unit} · tushum {fmt(b.revenue)}</Text>
            <Text style={{ fontWeight: "700", color: (b.profit ?? 0) < 0 ? colors.danger : "#047857" }}>Foyda: {b.profit == null ? "tan narx noma'lum" : `${fmt(b.profit)} so'm`}</Text>
          </View>
        ))}
      <Text style={[styles.muted, { fontSize: 12 }]}>Foydadan xarajatlar ayirilmagan. Partiya hisobi yoqilishidan oldingi sotuvlar bu yerda yo'q.</Text>
    </Sheet>
  );
}

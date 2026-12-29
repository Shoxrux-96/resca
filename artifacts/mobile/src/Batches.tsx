import { ActivityIndicator, Text, View } from "react-native";

import type { Product } from "./api";
import { useLoad } from "./session";
import { Sheet } from "./Sheet";
import { colors, styles } from "./ui";
import { tr, trv } from "./i18n";

type Batch = {
  id: number; lotNumber: string; createdAt: string; expiryDate: string | null;
  quantity: number; remaining: number; unitCost: number | null; soldQuantity: number; revenue: number; profit: number | null;
};

const fmt = (n: number, digits = 2) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(n);
const date = (d: string) => new Date(d).toLocaleDateString("ru-RU");

export function Batches({ product, onClose }: { product: Product; onClose: () => void }) {
  const { data: batches, error } = useLoad<Batch[]>(`/api/retail/products/${product.id}/batches`);
  const selling = batches?.find(b => b.remaining > 0)?.id;
  return (
    <Sheet title={tr("Partiyalar: {0}", product.name)} onClose={onClose}>
      {error && !batches ? <Text style={styles.error}>{error}</Text>
        : !batches ? <ActivityIndicator color={colors.primary} />
        : !batches.length ? <Text style={styles.muted}>{tr("Partiya yo'q")}</Text>
        : batches.map(b => (
          <View key={b.id} style={[styles.card, b.remaining <= 0 && { opacity: 0.6 }]}>
            <Text style={{ fontWeight: "700", fontSize: 16, color: colors.text }}>{b.lotNumber}{b.id === selling ? `  ${tr("· hozir sotilmoqda")}` : b.remaining <= 0 ? `  ${tr("· tugagan")}` : ""}</Text>
            <Text style={styles.muted}>{tr("Kelgan: {0}{1}", date(b.createdAt), b.expiryDate ? ` ${tr("· muddati {0}", date(b.expiryDate))}` : "")}</Text>
            <Text style={{ color: colors.text }}>{tr("Qoldiq: {0} / {1} {2}", fmt(b.remaining, 7), fmt(b.quantity, 7), trv(product.unit))}</Text>
            <Text style={{ color: colors.text }}>{tr("Tan narx: {0}", b.unitCost == null ? tr("kiritilmagan") : tr("{0} so'm", fmt(b.unitCost)))}</Text>
            <Text style={{ color: colors.text }}>{tr("Sotildi: {0} {1} · tushum {2}", fmt(b.soldQuantity, 7), trv(product.unit), fmt(b.revenue))}</Text>
            <Text style={{ fontWeight: "700", color: (b.profit ?? 0) < 0 ? colors.danger : "#047857" }}>{tr("Foyda: {0}", b.profit == null ? tr("tan narx noma'lum") : tr("{0} so'm", fmt(b.profit)))}</Text>
          </View>
        ))}
      <Text style={[styles.muted, { fontSize: 12 }]}>{tr("Foydadan xarajatlar ayirilmagan. Partiya hisobi yoqilishidan oldingi sotuvlar bu yerda yo'q.")}</Text>
    </Sheet>
  );
}

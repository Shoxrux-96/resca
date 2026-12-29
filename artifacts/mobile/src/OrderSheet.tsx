// Mijoz buyurtmasi chek ko'rinishida: saytdagi order-receipt.tsx bilan bir xil ma'lumotlar
import { Text, View } from "react-native";

import { call, kit, openMap, Pill, Small } from "./kit";
import { formatMoney, formatNumber } from "./money";
import { lineText, type ReceiptOrder } from "./order-form";
import { printOrder } from "./print";
import { Line, paper, Row } from "./ReceiptSheet";
import { ACTION, nextStatuses, STATUS, type Order } from "./retail";
import { useUser } from "./session";
import { Sheet } from "./Sheet";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

export const fullWhen = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function OrderReceipt({ order: o, shop }: { order: ReceiptOrder; shop: string }) {
  return (
    <View style={paper.sheet}>
      <Text style={paper.shop}>{shop}</Text>
      <Text style={[paper.center, { fontSize: 15, color: colors.text }]}>{o.id ? tr("Buyurtma № {0}", o.id) : tr("Yangi buyurtma")}</Text>
      {o.createdAt ? <Text style={paper.center}>{fullWhen(o.createdAt)}</Text> : null}
      <Line />
      <Row label={tr("Mijoz")} value={o.name || "—"} />
      <Row label={tr("Tel")} value={o.phone || "—"} />
      {o.deliveryType === "delivery" ? <Row label={tr("Manzil")} value={o.address || (o.id ? tr("lokatsiya bo'yicha") : "—")} /> : <Row label={tr("Olish")} value={tr("O'zi olib ketadi")} />}
      {o.notes ? <Row label={tr("Izoh")} value={o.notes} /> : null}
      <Line />
      {o.items.map((i, k) => (
        <View key={k} style={{ gap: 2 }}>
          <Text style={[paper.text, { fontWeight: "700" }]}>{i.name}</Text>
          <Row label={lineText(i)} value={formatNumber(i.total)} />
        </View>
      ))}
      <Line />
      <Row label={tr("JAMI")} value={formatMoney(o.totalAmount)} bold />
    </View>
  );
}

/** Chek, mijoz bilan bog'lanish va buyurtma holatini o'zgartirish bitta oynada. */
export function OrderSheet({ order: o, busy, onStatus, onClose }: { order: Order; busy: boolean; onStatus: (status: string) => void; onClose: () => void }) {
  const { role, venueName } = useUser(), shop = venueName ?? tr("Do'kon"), next = nextStatuses(o, role);
  return (
    <Sheet title={tr("Buyurtma № {0}", o.id)} onClose={onClose} footer={next.length ? (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {next.map((s, i) => <View key={s} style={{ flexGrow: 1 }}><Small title={ACTION[s]} solid={i === 0} danger={s === "cancelled"} disabled={busy} onPress={() => onStatus(s)} /></View>)}
      </View>
    ) : undefined}>
      <View style={kit.between}>
        <Text style={[styles.muted, { flex: 1 }]}>{o.courierName ? tr("Kuryer: {0}", o.courierName) : o.source === "phone" ? tr("Telefon orqali yozilgan") : o.source === "telegram" ? tr("Telegram botdan") : tr("Onlayn buyurtma")}</Text>
        <Pill {...(STATUS[o.status] ?? { label: o.status, color: colors.muted })} />
      </View>
      <OrderReceipt order={o} shop={shop} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        {o.phone ? <Small title={tr("Qo'ng'iroq")} icon="call-outline" onPress={() => call(o.phone!)} /> : null}
        {o.latitude != null && o.longitude != null ? <Small title={tr("Xarita")} icon="location-outline" onPress={() => openMap(o.latitude!, o.longitude!)} /> : null}
        <Small title={tr("Chop etish")} icon="print-outline" onPress={() => printOrder(o, shop, fullWhen(o.createdAt))} />
      </View>
    </Sheet>
  );
}

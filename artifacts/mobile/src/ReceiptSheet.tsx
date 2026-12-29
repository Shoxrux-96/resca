import { Image, StyleSheet, Text, View } from "react-native";

import { exactSum, formatMoney, formatNumber, roundTiyin, type Amount } from "./money";
import { checkNumber, PAY, type Sale } from "./retail";
import { useLoad, useSession } from "./session";
import { Sheet } from "./Sheet";
import { Button, colors } from "./ui";
import { tr } from "./i18n";

type Venue = { name: string; logoUrl: string | null; address: string | null };
const two = (n: number) => String(n).padStart(2, "0");

export const Line = () => <View style={paper.dash} />;
export function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return <View style={paper.row}><Text style={[paper.text, bold && paper.total]}>{label}</Text><Text style={[paper.text, paper.right, bold && paper.total]}>{value}</Text></View>;
}

/** Sotuv yoki vozvrat cheki: saytdagi "Kunlik sotuvlar" cheki bilan bir xil ma'lumotlar. */
export function ReceiptSheet({ sale, change = 0, title, done = tr("Yopish"), onClose }: { sale: Sale; change?: number; title?: string; done?: string; onClose: () => void }) {
  const { session } = useSession();
  const { data: venue } = useLoad<Venue>(`/api/venues/${sale.venueId}`);
  const at = new Date(sale.createdAt), back = !!sale.returnOf;
  const logo = venue?.logoUrl ? (/^(https?:|data:)/.test(venue.logoUrl) ? venue.logoUrl : `${session?.server.replace(/\/+$/, "")}/${venue.logoUrl.replace(/^\/+/, "")}`) : null;
  const paid: [string, Amount][] = [[tr("Naqd"), sale.cashAmount], [tr("Karta"), sale.cardAmount], [tr("O'tkazma"), sale.transferAmount], [back ? tr("Qarzdan ayirildi") : tr("Qarz"), sale.debtAmount]];
  const parts = paid.filter(([, v]) => Number(v) !== 0);
  const customer = sale.customerName || sale.debtCustomerName;
  return (
    <Sheet title={title ?? (back ? tr("Vozvrat cheki") : tr("Sotuv cheki"))} onClose={onClose} footer={<Button title={done} onPress={onClose} />}>
      <View style={paper.sheet}>
        {logo ? <Image source={{ uri: logo }} accessibilityLabel={tr("Do'kon logotipi")} resizeMode="contain" style={{ width: 130, height: 60, alignSelf: "center" }} /> : null}
        <Text style={paper.shop}>{venue?.name ?? session?.user.venueName ?? tr("Do'kon")}</Text>
        {venue?.address ? <Text style={paper.center}>{venue.address}</Text> : null}
        <Text style={paper.center}>{back ? tr("Vozvrat cheki (asl chek {0})", checkNumber(sale.returnOf!)) : tr("Sotuv cheki")}</Text>
        <Line />
        <Row label={tr("Chek №")} value={checkNumber(sale.id)} />
        <Row label={tr("Sana")} value={`${two(at.getDate())}.${two(at.getMonth() + 1)}.${at.getFullYear()} ${two(at.getHours())}:${two(at.getMinutes())}`} />
        {sale.place ? <Row label={tr("Joy")} value={sale.place} /> : null}
        <Row label={tr("Kassir")} value={sale.cashierName || "—"} />
        {customer ? <Row label={tr("Mijoz")} value={customer} /> : null}
        <Line />
        {sale.items.map(i => (
          <View key={i.id} style={{ gap: 2 }}>
            <Text style={[paper.text, { fontWeight: "700" }]}>{i.productName}</Text>
            <Row label={`${formatNumber(i.quantity)} × ${formatNumber(roundTiyin(i.unitPrice))}`} value={formatNumber(i.total)} />
          </View>
        ))}
        <Line />
        {sale.discountAmount > 0 ? <><Row label={tr("Chegirmasiz")} value={formatMoney(exactSum([sale.totalAmount, sale.discountAmount]))} /><Row label={sale.promoCode ? tr("Chegirma ({0})", sale.promoCode) : tr("Chegirma")} value={formatMoney(-sale.discountAmount)} /></> : null}
        {sale.serviceAmount ? <Row label={tr("Xizmat haqi")} value={formatMoney(sale.serviceAmount)} /> : null}
        <Row label={tr("JAMI")} value={formatMoney(sale.totalAmount)} bold />
        {parts.length ? parts.map(([label, v]) => <Row key={label} label={label} value={formatMoney(v)} />) : <Row label={tr("To'lov turi")} value={PAY[sale.paymentType] ?? sale.paymentType} />}
        {change > 0 ? <Row label={tr("Qaytim")} value={formatMoney(change)} bold /> : null}
        <Line />
        <Text style={paper.center}>{back ? tr("Sababi: {0}", sale.notes ?? "—") : tr("Xaridingiz uchun rahmat!")}</Text>
      </View>
    </Sheet>
  );
}

export const paper = StyleSheet.create({
  sheet: { backgroundColor: "#fff", borderRadius: 6, padding: 20, gap: 7, width: "100%", maxWidth: 400, alignSelf: "center", elevation: 3, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  shop: { fontSize: 20, fontWeight: "800", textAlign: "center", color: colors.text },
  center: { textAlign: "center", color: colors.muted, fontSize: 13 },
  dash: { borderTopWidth: 1, borderStyle: "dashed", borderColor: "#9CA3AF", marginVertical: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  text: { color: colors.text, fontSize: 14 },
  right: { flexShrink: 1, textAlign: "right" },
  total: { fontSize: 18, fontWeight: "800" },
});

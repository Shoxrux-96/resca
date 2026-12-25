import { Text, View } from "react-native";

import { codeInfo } from "./code-info";
import { colors, styles } from "./ui";

const date = (d: string) => d.split("-").reverse().join(".");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function CodeInfo({ code }: { code: string }) {
  const { gtin, valid, inStore, country, gs1 } = codeInfo(code);
  const line = (label: string, value?: string) => (value ? <Text style={{ color: colors.text }}>{label}: {value}</Text> : null);
  if (!gtin) return <Text style={styles.muted} selectable>Kodda mahsulot ma'lumoti yo'q: {code}</Text>;
  const expired = !!gs1?.expiryDate && gs1.expiryDate < today();
  return (
    <View style={{ gap: 3 }}>
      <Text style={{ fontWeight: "700", color: colors.text }}>Koddan o'qilgan</Text>
      {line("Mahsulot kodi", gtin.replace(/^0{6}(?=\d{8}$)/, "").replace(/^0(?=\d{13}$)/, ""))}
      {line("Kod ro'yxatdan o'tgan davlat", country)}
      {inStore ? <Text style={styles.muted}>Do'kon ichki kodi (ishlab chiqaruvchiniki emas)</Text> : null}
      {line("Partiya", gs1?.lot)}
      {line("Ishlab chiqarilgan", gs1?.productionDate && date(gs1.productionDate))}
      {line("Yaroqlilik muddati", gs1?.expiryDate && date(gs1.expiryDate))}
      {line("Seriya raqami", gs1?.serial)}
      {expired ? <Text style={[styles.error, { fontWeight: "700" }]}>⚠ Yaroqlilik muddati o'tgan</Text> : null}
      {!valid && !inStore ? <Text style={[styles.error, { fontWeight: "700" }]}>⚠ Kodning tekshiruv raqami noto'g'ri: shubhali yoki xato o'qilgan</Text> : null}
      <Text style={[styles.muted, { fontSize: 12 }]}>Asl yoki soxtaligi bu yerda aniqlanmaydi. Markirovkali tovarni rasmiy Asl Belgisi ilovasida tekshiring.</Text>
    </View>
  );
}

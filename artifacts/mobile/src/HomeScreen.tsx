import { ScrollView, Text, View } from "react-native";

import type { Session } from "./api";
import { Button, styles } from "./ui";

const ROLES: Record<string, { label: string; next: string }> = {
  owner: { label: "Tizim egasi", next: "Korxonalar va hisobotlar" },
  admin: { label: "Admin", next: "Hisobotlar va xodimlar" },
  shop_admin: { label: "Do'kon admini", next: "Hisobotlar va xodimlar" },
  kassir: { label: "Kassir", next: "Sotuv" },
  shop_kassir: { label: "Do'kon kassiri", next: "Skanerlab sotish" },
  shop_worker: { label: "Do'kon xodimi", next: "Sotuv" },
  warehouse_manager: { label: "Omborchi", next: "Qoldiq, partiyalar va kirim" },
  warehouse_delivery: { label: "Do'kon dastavkachisi", next: "Yetkazish buyurtmalari" },
  waiter: { label: "Ofitsiant", next: "Buyurtma olish" },
  oshpaz: { label: "Oshpaz", next: "Buyurtmalar navbati" },
  dastavkachi: { label: "Dastavkachi", next: "Yetkazish buyurtmalari va xabarnomalar" },
};
const SCANNER_ROLES = ["admin", "shop_admin", "shop_kassir", "shop_worker", "warehouse_manager", "warehouse_delivery", "kassir"];

export function HomeScreen({ session, onScan, onLogout }: { session: Session; onScan: () => void; onLogout: () => void }) {
  const { user } = session;
  const role = ROLES[user.role] ?? { label: user.role, next: "" };
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.title}>{user.name || user.username}</Text>
        <Text style={styles.muted}>{[role.label, user.venueName].filter(Boolean).join(" · ")}</Text>
      </View>
      {user.venueId && SCANNER_ROLES.includes(user.role) ? <Button title="Mahsulotni skanerlash" onPress={onScan} /> : null}
      {role.next ? (
        <View style={styles.card}>
          <Text style={{ fontWeight: "600" }}>Keyingi bosqichlarda</Text>
          <Text style={styles.muted}>{role.next}</Text>
        </View>
      ) : null}
      <Button title="Chiqish" secondary onPress={onLogout} />
    </ScrollView>
  );
}

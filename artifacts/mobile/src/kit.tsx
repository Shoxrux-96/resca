// Ekranlarda takrorlanadigan bo'laklar
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { DEFAULT_SERVER } from "./api";
import { formatMoney, type Amount } from "./money";
import { colors, styles } from "./ui";
import { lang, tr } from "./i18n";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Page({ children, refreshing, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 14, gap: 12 }} keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} /> : undefined}>
      {children}
    </ScrollView>
  );
}

/** Ma'lumot kelmaguncha aylanma, kelmasa xato va qayta urinish. */
export function Waiting({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 24, backgroundColor: colors.bg }}>
      {error ? <><Text style={[styles.error, { textAlign: "center" }]}>{error}</Text><Small title={tr("Qayta urinish")} icon="refresh" onPress={onRetry} /></>
        : <ActivityIndicator size="large" color={colors.primary} />}
    </View>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <Text style={[styles.muted, { textAlign: "center", paddingVertical: 24 }]}>{children}</Text>;
export const Heading = ({ children }: { children: ReactNode }) => <Text style={kit.heading}>{children}</Text>;

export function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "bad" | "warn" }) {
  return (
    <View style={kit.stat}>
      <Text style={[styles.muted, { fontSize: 13 }]}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 20, fontWeight: "700", color: tone === "bad" ? colors.danger : tone === "warn" ? "#B45309" : colors.text }}>{value}</Text>
      {note ? <Text style={[styles.muted, { fontSize: 12 }]}>{note}</Text> : null}
    </View>
  );
}
export const Stats = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{children}</View>;

export function Pair({ label, value, bold }: { label: string; value: Amount; bold?: boolean }) {
  return (
    <View style={kit.between}>
      <Text style={bold ? kit.bold : styles.muted}>{label}</Text>
      <Text style={[{ color: colors.text }, bold && kit.bold]}>{formatMoney(value)}</Text>
    </View>
  );
}

export function Small({ title, icon, onPress, solid, danger, disabled }: { title: string; icon?: IconName; onPress: () => void; solid?: boolean; danger?: boolean; disabled?: boolean }) {
  const color = solid ? "#fff" : danger ? colors.danger : colors.primaryText;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [kit.small, solid && { backgroundColor: colors.primary, borderColor: colors.primary }, (pressed || disabled) && { opacity: 0.6 }]}>
      {icon ? <Ionicons name={icon} size={18} color={color} /> : null}
      <Text style={{ color, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, color = colors.text, disabled }: { icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={4} disabled={disabled} onPress={onPress} style={({ pressed }) => [kit.icon, (pressed || disabled) && { opacity: 0.5 }]}>
      <Ionicons name={icon} size={20} color={color} />
    </Pressable>
  );
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(([key, label]) => (
        <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: key === value }} onPress={() => onChange(key)}
          style={[kit.chip, key === value && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
          <Text style={{ color: key === value ? "#fff" : colors.text, fontWeight: "600" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={[styles.input, { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }]}>
      <Ionicons name="search" size={18} color={colors.muted} />
      <TextInput accessibilityLabel={placeholder} placeholder={placeholder} placeholderTextColor={colors.muted} value={value} onChangeText={onChange} autoCorrect={false}
        style={{ flex: 1, fontSize: 16, color: colors.text, paddingVertical: 10 }} />
      {value ? <Pressable accessibilityLabel={tr("Tozalash")} hitSlop={10} onPress={() => onChange("")}><Ionicons name="close-circle" size={18} color={colors.muted} /></Pressable> : null}
    </View>
  );
}

export function Pill({ label, color }: { label: string; color: string }) {
  return <View style={{ backgroundColor: `${color}1F`, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color, fontSize: 12, fontWeight: "700" }}>{label}</Text></View>;
}

const AVATAR = ["#BE123C", "#1D4ED8", "#047857", "#7E22CE", "#0F766E", "#B45309"];
/** Ism bosh harflari bilan doira; rangi ismga bog'liq, shuning uchun hamma joyda bir xil. */
export function Avatar({ name, size, color }: { name: string; size: number; color?: string }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map(w => w[0] ?? "").join("").toUpperCase() || "?";
  const own = AVATAR[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR.length];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: color ? "#fff" : own }}>
      <Text style={{ color: color ?? "#fff", fontWeight: "800", fontSize: size * 0.38 }}>{letters}</Text>
    </View>
  );
}

export const call = (phone: string) => { Linking.openURL(`tel:${phone}`).catch(() => {}); };
export const openPrivacy = () => { Linking.openURL(`${DEFAULT_SERVER}/privacy?lang=${lang}`).catch(() => {}); };
export const openMap = (lat: number, lng: number) => { Linking.openURL(`https://www.google.com/maps?q=${lat},${lng}`).catch(() => {}); };
export const time = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
export const dayTime = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const kit = StyleSheet.create({
  heading: { fontSize: 16, fontWeight: "700", color: colors.text, marginTop: 6 },
  bold: { fontWeight: "700", fontSize: 16, color: colors.text },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  stat: { flexGrow: 1, flexBasis: "46%", backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 2 },
  small: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  icon: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  chip: { minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 99, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
});

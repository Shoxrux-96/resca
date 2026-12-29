import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

export const colors = {
  primary: "#FF0000", // logo rangi: tugma, yoqish belgisi, faol sahifa
  primaryText: "#CC0000", // oq fondagi mayda yozuv uchun to'qroq
  bg: "#F4F5F7",
  card: "#FFFFFF",
  text: "#111827",
  muted: "#6B7280",
  border: "#D1D5DB",
  danger: "#991B1B",
};

export function Button({ title, onPress, loading, secondary }: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondary, (pressed || loading) && { opacity: 0.7 }]}
    >
      {loading
        ? <ActivityIndicator color={secondary ? colors.primary : "#fff"} />
        : <Text style={[styles.text, secondary && { color: colors.primaryText }]}>{title}</Text>}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  button: { backgroundColor: colors.primary, borderRadius: 10, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  secondary: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.primary },
  text: { color: "#fff", fontWeight: "600", fontSize: 16 },
  screen: { flex: 1, backgroundColor: colors.bg, padding: 20, gap: 14 },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 6, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 24, fontWeight: "700", color: colors.text },
  muted: { color: colors.muted },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, minHeight: 48, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  error: { color: colors.danger },
});

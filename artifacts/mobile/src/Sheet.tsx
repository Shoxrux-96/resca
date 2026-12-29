import { isRunningInExpoGo } from "expo";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { colors } from "./ui";
import { tr } from "./i18n";

// Klaviatura uchun joy: APK'da oyna o'zi qisqarmaydi, joyni shu qo'shadi. Android'dagi Expo Go'da oyna o'zi qisqaradi, qo'shilsa ikki baravar ko'tarilib maydon yopilib qoladi
export const LIFT = Platform.OS === "android" && isRunningInExpoGo() ? undefined : "padding";

// To'liq ekranli oyna: sarlavha, aylanadigan tana va ixtiyoriy pastki tugmalar
export function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  return (
    <Modal visible statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.primary }} edges={["top"]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
            <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 18, fontWeight: "700" }}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Yopish")} hitSlop={12} onPress={onClose}>
              <Text style={{ color: "#fff", fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={LIFT}>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
            {footer ? (
              <SafeAreaView edges={["bottom"]} style={{ padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
                {footer}
              </SafeAreaView>
            ) : null}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

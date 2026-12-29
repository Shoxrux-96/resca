import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SessionProvider, useSession } from "../session";
import { colors } from "../ui";
import { tr } from "../i18n";

function Routes() {
  const { session, loading } = useSession();
  if (loading) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.bg }}><ActivityIndicator size="large" color={colors.primary} /></View>;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={!session}><Stack.Screen name="login" /></Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="scan" />
        <Stack.Screen name="table" options={{ headerShown: true, title: tr("Stol") }} />
        <Stack.Screen name="sales" options={{ headerShown: true, title: tr("Sotuvlar") }} />
        <Stack.Screen name="debts" options={{ headerShown: true, title: tr("Mijozlar va qarz") }} />
        <Stack.Screen name="analytics" options={{ headerShown: true, title: tr("Korxona hisobotlari") }} />
        <Stack.Screen name="report" options={{ headerShown: true, title: tr("Hisobotlarim") }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SessionProvider><Routes /></SessionProvider>
    </SafeAreaProvider>
  );
}

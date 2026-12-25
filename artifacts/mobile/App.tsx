import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { ApiError, clearSession, loadSession, request, saveSession, type Session, type User } from "./src/api";
import { HomeScreen } from "./src/HomeScreen";
import { LoginScreen } from "./src/LoginScreen";
import { ScanScreen } from "./src/ScanScreen";
import { colors } from "./src/ui";

export default function App() {
  const [session, setSession] = useState<Session | null>();
  const [scanning, setScanning] = useState(false);

  const logout = () => {
    clearSession();
    setScanning(false);
    setSession(null);
  };

  useEffect(() => {
    loadSession()
      .then(async saved => {
        setSession(saved);
        if (!saved) return;
        // Muddati tugagan yoki o'chirilgan xodim qayta kirishi kerak; internet yo'q bo'lsa sessiya saqlanadi
        try {
          const user = await request<User>(saved.server, "/api/auth/me", saved.token);
          setSession(s => (s ? { ...s, user } : s));
        } catch (e) {
          if ((e as ApiError).status === 401) logout();
        }
      })
      .catch(() => setSession(null));
  }, []);

  // Android "orqaga" tugmasi skanerdan bosh ekranga qaytaradi
  useEffect(() => {
    if (!scanning) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setScanning(false);
      return true;
    });
    return () => sub.remove();
  }, [scanning]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <StatusBar style="dark" />
        {session === undefined ? <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />
          : !session ? <LoginScreen onLogin={s => { saveSession(s); setSession(s); }} />
          : scanning ? <ScanScreen session={session} onBack={() => setScanning(false)} onExpired={logout} />
          : <HomeScreen session={session} onScan={() => setScanning(true)} onLogout={logout} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

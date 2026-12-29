import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, DEFAULT_SERVER, request, type Session, type User } from "./api";
import { LanguageChips } from "./LanguageChips";
import { openPrivacy } from "./kit";
import { Logo } from "./Logo";
import { Button, colors, styles } from "./ui";
import { tr } from "./i18n";

/** 901234567 → "90 123 45 67" */
const pretty = (d: string) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7)].filter(Boolean).join(" ");

export function LoginScreen({ onLogin }: { onLogin: (s: Session) => void }) {
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [focus, setFocus] = useState<"phone" | "password" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (phone.length !== 9) return setError(tr("Telefon raqamni to'liq yozing"));
    if (!password) return setError(tr("Parolni yozing"));
    setBusy(true);
    setError("");
    try {
      const res = await request<{ token: string; user: User }>(DEFAULT_SERVER, "/api/auth/login", undefined, { phone: `+998${phone}`, password });
      // Hodimning oldingi tili boshqa bo'lsa, sessiya saqlanib, ilova shu tilda qayta ochiladi
      onLogin({ server: DEFAULT_SERVER, token: res.token, user: res.user });
    } catch (e) {
      const err = e as ApiError;
      setError(err.status === 401 ? tr("Telefon raqam yoki parol noto'g'ri") : err.status === 0 ? tr("Serverga ulanib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring") : err.message);
    } finally {
      setBusy(false);
    }
  };
  const changePhone = (text: string) => {
    const digits = text.replace(/\D/g, "");
    // Nusxalab qo'yilgan to'liq raqamdagi davlat kodi olib tashlanadi
    const next = (digits.length >= 12 && digits.startsWith("998") ? digits.slice(3) : digits).slice(0, 9);
    setPhone(next);
    setError("");
    if (next.length === 9 && phone.length === 8) passwordRef.current?.focus();
  };
  const box = (name: "phone" | "password") => [login.box, focus === name && { borderColor: colors.primary, backgroundColor: colors.card }];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 20 }} keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={[login.hero, { paddingTop: insets.top + 44 }]}>
          <View style={login.logo}><Logo height={84} /></View>
          <Text style={login.tagline}>{tr("Savdo, ombor va buyurtmalar bir joyda")}</Text>
          <View style={{ marginTop: 14 }}><LanguageChips light /></View>
        </View>

        <View style={login.card}>
          <View style={{ gap: 4 }}>
            <Text style={styles.title}>{tr("Xush kelibsiz")}</Text>
            <Text style={styles.muted}>{tr("Hisobingizga kirish uchun ma'lumotlarni yozing")}</Text>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={login.label}>{tr("Telefon raqam")}</Text>
            <View style={box("phone")}>
              <Ionicons name="call-outline" size={20} color={colors.muted} />
              <Text style={login.code}>+998</Text>
              <TextInput style={login.input} accessibilityLabel={tr("Telefon raqam")} placeholder="90 123 45 67" placeholderTextColor="#9CA3AF" keyboardType="phone-pad" autoComplete="tel"
                value={pretty(phone)} onChangeText={changePhone} onFocus={() => setFocus("phone")} onBlur={() => setFocus(null)} returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={login.label}>{tr("Parol")}</Text>
            <View style={box("password")}>
              <Ionicons name="lock-closed-outline" size={20} color={colors.muted} />
              <TextInput ref={passwordRef} style={login.input} accessibilityLabel={tr("Parol")} placeholder={tr("Parolingiz")} placeholderTextColor="#9CA3AF" secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} autoComplete="current-password"
                value={password} onChangeText={v => { setPassword(v); setError(""); }} onFocus={() => setFocus("password")} onBlur={() => setFocus(null)} returnKeyType="go" onSubmitEditing={submit} />
              <Pressable accessibilityRole="button" accessibilityLabel={visible ? tr("Parolni yashirish") : tr("Parolni ko'rsatish")} hitSlop={12} onPress={() => setVisible(v => !v)}>
                <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={22} color={colors.muted} />
              </Pressable>
            </View>
          </View>
          {error ? (
            <View accessibilityLiveRegion="polite" style={login.error}>
              <Ionicons name="alert-circle" size={20} color={colors.danger} />
              <Text style={[styles.error, { flex: 1 }]}>{error}</Text>
            </View>
          ) : null}
          <Button title={tr("Kirish")} onPress={submit} loading={busy} />
          <Text style={[styles.muted, { textAlign: "center", fontSize: 13 }]}>{tr("Parolni unutdingizmi? Administratoringizga murojaat qiling")}</Text>
        </View>
        <Text accessibilityRole="link" onPress={openPrivacy} style={[styles.muted, { textAlign: "center", fontSize: 13, padding: 16, textDecorationLine: "underline" }]}>{tr("Maxfiylik siyosati")}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const login = StyleSheet.create({
  hero: { backgroundColor: colors.primary, alignItems: "center", paddingBottom: 84, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  logo: { backgroundColor: "#fff", borderRadius: 26, paddingVertical: 14, paddingHorizontal: 20, marginBottom: 14, elevation: 6, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  tagline: { color: "#fff", fontWeight: "600", fontSize: 15, marginTop: 2 },
  card: { backgroundColor: colors.card, marginHorizontal: 18, marginTop: -52, borderRadius: 22, padding: 20, gap: 16, elevation: 4, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  label: { fontSize: 14, fontWeight: "600", color: colors.text },
  box: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: "#E5E7EB", backgroundColor: colors.bg },
  code: { fontSize: 16, fontWeight: "600", color: colors.text },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 12 },
  error: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#FEF2F2", borderRadius: 12, padding: 12 },
});

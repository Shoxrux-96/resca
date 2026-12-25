import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View } from "react-native";

import { ApiError, DEFAULT_SERVER, request, type Session, type User } from "./api";
import { Button, colors, styles } from "./ui";

export function LoginScreen({ onLogin }: { onLogin: (s: Session) => void }) {
  const [server, setServer] = useState(DEFAULT_SERVER);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (phone.length !== 9) return setError("+998 dan keyin 9 ta raqam yozing");
    if (!password) return setError("Parolni yozing");
    if (!/^https?:\/\/\S+$/.test(server.trim())) return setError("Server manzili http:// yoki https:// bilan boshlanadi");
    setBusy(true);
    setError("");
    try {
      const res = await request<{ token: string; user: User }>(server.trim(), "/api/auth/login", undefined, { phone: `+998${phone}`, password });
      if (res.user.role === "supplier") return setError("Ta'minotchi kabineti saytda: resca.uz ga brauzer orqali kiring");
      onLogin({ server: server.trim(), token: res.token, user: res.user });
    } catch (e) {
      const err = e as ApiError;
      setError(err.status === 401 ? "Telefon raqam yoki parol noto'g'ri" : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={[styles.screen, { flexGrow: 1, justifyContent: "center" }]} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: colors.primary, fontSize: 32 }]}>resca.uz</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: colors.text }}>+998</Text>
          <TextInput style={[styles.input, { flex: 1 }]} accessibilityLabel="Telefon raqam" placeholder="90 123 45 67" placeholderTextColor={colors.muted} keyboardType="phone-pad" value={phone}
            onChangeText={text => {
              const digits = text.replace(/\D/g, "");
              // Nusxalab qo'yilgan to'liq raqamdagi davlat kodi olib tashlanadi
              setPhone((digits.length >= 12 && digits.startsWith("998") ? digits.slice(3) : digits).slice(0, 9));
            }} />
        </View>
        <TextInput style={styles.input} placeholder="Parol" placeholderTextColor={colors.muted} secureTextEntry value={password} onChangeText={setPassword} onSubmitEditing={submit} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Kirish" onPress={submit} loading={busy} />
        <Text style={styles.muted}>Server manzili</Text>
        <TextInput style={styles.input} autoCapitalize="none" autoCorrect={false} keyboardType="url" value={server} onChangeText={setServer} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

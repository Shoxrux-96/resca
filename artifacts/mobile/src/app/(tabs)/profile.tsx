import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";

import type { User } from "../../api";
import { Avatar, openPrivacy, Page, Small, type IconName } from "../../kit";
import { LanguageChips } from "../../LanguageChips";
import { ProfileWork } from "../../ProfileWork";
import { ROLE_NAMES } from "../../roles";
import { useSend, useSession, useUser } from "../../session";
import { Sheet } from "../../Sheet";
import { Button, colors, styles } from "../../ui";
import { tr } from "../../i18n";

/** "+998901234567" → "+998 90 123 45 67" */
const nicePhone = (v: string) => v.replace(/^\+?998(\d{2})(\d{3})(\d{2})(\d{2})$/, "+998 $1 $2 $3 $4");
const since = (iso: string) => {
  const d = new Date(iso), days = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000));
  return `${d.toLocaleDateString("ru-RU")}${days ? ` ${tr("({0} kun)", days)}` : ` ${tr("(bugun)")}`}`;
};

function Info({ rows }: { rows: [IconName, string, string | null | undefined][] }) {
  const shown = rows.filter(r => r[2]);
  return (
    <View style={[styles.card, { padding: 0, gap: 0 }]}>
      {shown.map(([icon, label, value], i) => (
        <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderTopWidth: i ? 1 : 0, borderColor: colors.bg }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#FFECEC", alignItems: "center", justifyContent: "center" }}><Ionicons name={icon} size={19} color={colors.primary} /></View>
          <View style={{ flex: 1 }}><Text style={[styles.muted, { fontSize: 12 }]}>{label}</Text><Text selectable style={{ fontSize: 16, fontWeight: "600", color: colors.text }}>{value}</Text></View>
        </View>
      ))}
    </View>
  );
}

export default function Profile() {
  const user = useUser(), name = user.name || user.phone || "", role = ROLE_NAMES[user.role] ?? user.role;
  const { session, signIn, signOut, api } = useSession();
  const { send, busy } = useSend();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);

  const leave = () => Alert.alert(tr("Ilovadan chiqilsinmi?"), tr("Qayta kirish uchun telefon raqam va parol kerak bo'ladi."), [
    { text: tr("Yo'q"), style: "cancel" },
    { text: tr("Chiqish"), style: "destructive", onPress: async () => { await api("/api/auth/logout", {}).catch(() => {}); signOut(); } },
  ]);
  const save = async () => {
    setError(f.next.length < 8 ? tr("Yangi parol kamida 8 belgi bo'lsin") : f.next !== f.again ? tr("Yangi parollar bir xil emas") : "");
    if (f.next.length < 8 || f.next !== f.again || !session) return;
    try {
      const fresh = await send<{ token: string; user: User }>("/api/auth/change-password", { currentPassword: f.current, newPassword: f.next });
      signIn({ server: session.server, token: fresh.token, user: fresh.user });
      setOpen(false);
      Alert.alert(tr("Parol almashtirildi"), tr("Boshqa qurilmalarda yangi parol bilan qayta kiriladi."));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const field = (label: string, key: keyof typeof f) => (
    <View key={key} style={{ justifyContent: "center" }}>
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={colors.muted} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} value={f[key]} onChangeText={v => setF(x => ({ ...x, [key]: v }))} style={[styles.input, { paddingRight: 48 }]} />
      <Pressable accessibilityRole="button" accessibilityLabel={visible ? tr("Parolni yashirish") : tr("Parolni ko'rsatish")} hitSlop={10} onPress={() => setVisible(v => !v)} style={{ position: "absolute", right: 14 }}>
        <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={22} color={colors.muted} />
      </Pressable>
    </View>
  );

  return (
    <Page>
      <View style={{ backgroundColor: colors.primary, borderRadius: 18, padding: 20, alignItems: "center", gap: 8 }}>
        <Avatar name={name} size={84} color={colors.primary} />
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800", textAlign: "center" }}>{name}</Text>
        <View style={{ backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 99, paddingHorizontal: 14, paddingVertical: 5 }}><Text style={{ color: "#fff", fontWeight: "700" }}>{role}</Text></View>
        {user.venueName ? <Text style={{ color: "#fff" }}>{user.venueName}</Text> : null}
      </View>
      <Info rows={[
        ["call-outline", tr("Telefon raqami (login)"), user.phone && nicePhone(user.phone)],
        ["briefcase-outline", tr("Lavozimi"), role],
        ["storefront-outline", tr("Korxona"), user.venueName],
        ["calendar-outline", tr("Tizimda ishlaydi"), user.createdAt && since(user.createdAt)],
        ["id-card-outline", tr("Tizimdagi raqami"), `№ ${user.id}`],
      ]} />
      <View style={[styles.card, { gap: 10 }]}><Text style={styles.muted}>{tr("Ilova tili")}</Text><LanguageChips onPick={next => api("/api/auth/language", { language: next }, { method: "PUT" }).catch(() => {})} /></View>
      <ProfileWork />
      <Small title={tr("Parolni almashtirish")} icon="key-outline" onPress={() => { setF({ current: "", next: "", again: "" }); setError(""); setVisible(false); setOpen(true); }} />
      <Small title={tr("Maxfiylik siyosati")} icon="shield-checkmark-outline" onPress={openPrivacy} />
      <Small title={tr("Chiqish")} icon="log-out-outline" danger onPress={leave} />
      <Text style={[styles.muted, { textAlign: "center", fontSize: 12 }]}>{tr("resca.uz ilovasi, {0}", Constants.expoConfig?.version)}</Text>
      {open ? (
        <Sheet title={tr("Parolni almashtirish")} onClose={() => { if (!busy) setOpen(false); }} footer={<>{error ? <Text style={styles.error}>{error}</Text> : null}<Button title={tr("Saqlash")} loading={busy} onPress={save} /></>}>
          {field(tr("Joriy parol"), "current")}
          {field(tr("Yangi parol (kamida 8 belgi)"), "next")}
          {field(tr("Yangi parol, yana bir marta"), "again")}
        </Sheet>
      ) : null}
    </Page>
  );
}

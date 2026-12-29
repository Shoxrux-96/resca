// Izlab tanlanadigan maydon: bosilganda to'liq ekranda qidiruv va ro'yxat ochiladi
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { FlatList, Modal, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { Empty, IconButton, SearchBox } from "./kit";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

/** Katta-kichik harf, tutuq belgisi va tinish belgilari farq qilmaydi. */
const norm = (v: string) => v.toLowerCase().replace(/[‘’ʻʼ`'"«».,+()-]/g, "").trim();
export type ComboOption<T> = { key: string; label: string; hint?: string; find?: string; item: T };

export function Combo<T>({ label, value, placeholder, options, onPick, onText, empty }: {
  label: string; value: string; placeholder: string; options: ComboOption<T>[]; onPick: (item: T) => void;
  /** Berilsa, ro'yxatda yo'q nomni ham yozish mumkin */ onText?: (text: string) => void; empty: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const words = norm(text).split(/\s+/), q = norm(text);
  const rank = (o: ComboOption<T>) => { const l = norm(o.label); return l === q ? 0 : l.startsWith(q) ? 1 : 2; };
  const shown = q ? options.filter(o => { const all = norm(`${o.label} ${o.hint ?? ""} ${o.find ?? ""}`); return words.every(w => all.includes(w)); }).sort((a, b) => rank(a) - rank(b)) : options;
  const close = () => { setOpen(false); setText(""); };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={[styles.input, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
        <Text numberOfLines={2} style={{ flex: 1, fontSize: 16, paddingVertical: 8, color: value ? colors.text : colors.muted }}>{value || placeholder}</Text>
        <Ionicons name="search" size={18} color={colors.muted} />
      </Pressable>
      {open ? (
        <Modal visible statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={close}>
          <SafeAreaProvider>
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 12 }}>
                <SearchBox value={text} onChange={setText} placeholder={placeholder} />
                <IconButton icon="close" label={tr("Yopish")} onPress={close} />
              </View>
              <FlatList data={shown} keyExtractor={o => o.key} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24, gap: 8 }}
                ListHeaderComponent={onText && text.trim() ? (
                  <Pressable accessibilityRole="button" onPress={() => { onText(text.trim()); close(); }} style={[styles.card, { padding: 14, borderColor: colors.primary }]}>
                    <Text style={{ color: colors.primaryText, fontWeight: "600" }}>{tr("\"{0}\" deb yozish", text.trim())}</Text>
                  </Pressable>
                ) : undefined}
                ListEmptyComponent={<Empty>{empty}</Empty>}
                renderItem={({ item: o }) => (
                  <Pressable accessibilityRole="button" onPress={() => { onPick(o.item); close(); }} style={({ pressed }) => [styles.card, { padding: 14, gap: 2 }, pressed && { opacity: 0.6 }]}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: "600" }}>{o.label}</Text>
                    {o.hint ? <Text style={styles.muted}>{o.hint}</Text> : null}
                  </Pressable>
                )} />
            </SafeAreaView>
          </SafeAreaProvider>
        </Modal>
      ) : null}
    </>
  );
}

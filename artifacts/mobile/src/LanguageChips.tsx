import { Pressable, Text, View } from "react-native";

import { LANGS, lang, setLanguage, tr, type Lang } from "./i18n";
import { colors } from "./ui";

/** Til tanlash. `light` — qizil fon ustida turganda. */
export function LanguageChips({ light, onPick }: { light?: boolean; onPick?: (next: Lang) => Promise<unknown> }) {
  const pick = async (next: Lang) => {
    if (next === lang) return;
    await onPick?.(next);
    await setLanguage(next);
  };
  const line = light ? "rgba(255,255,255,0.6)" : colors.primary;
  return (
    <View accessibilityLabel={tr("Tilni tanlash")} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
      {LANGS.map(([code, name]) => {
        const on = code === lang, fill = light ? "#fff" : colors.primary;
        return (
          <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => pick(code)} hitSlop={4}
            style={{ borderRadius: 99, borderWidth: 1, borderColor: on ? fill : line, backgroundColor: on ? fill : "transparent", paddingHorizontal: 12, paddingVertical: 7 }}>
            <Text style={{ fontWeight: "700", fontSize: 13, color: on === !!light ? colors.primaryText : "#fff" }}>{name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

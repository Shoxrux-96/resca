import { useState } from "react";
import { FlatList, Modal, Pressable, Text, View } from "react-native";

import { colors, styles } from "./ui";
import { tr } from "./i18n";

export type Option = { label: string; value: string };

// Saytdagi <select> o'rniga: bosilganda pastdan ro'yxat ochiladi
export function Select({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: Option[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find(o => o.value === value);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={[styles.input, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }]}
      >
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, color: value ? colors.text : colors.muted }}>{selected?.label ?? tr("Tanlang...")}</Text>
        <Text style={{ color: colors.muted }}>▼</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" }}>
          <Pressable accessibilityLabel={tr("Yopish")} style={{ flex: 1, minHeight: 80 }} onPress={() => setOpen(false)} />
          <View style={{ maxHeight: "70%", backgroundColor: colors.card, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: 24 }}>
            <Text style={{ fontWeight: "700", fontSize: 16, color: colors.text, padding: 16 }}>{label}</Text>
            <FlatList
              data={options}
              keyExtractor={o => o.value || "-"}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => { onChange(item.value); setOpen(false); }}
                  style={{ paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.bg }}
                >
                  <Text style={{ fontSize: 16, color: item.value === value ? colors.primaryText : colors.text, fontWeight: item.value === value ? "700" : "400" }}>
                    {item.label}{item.value === value ? "  ✓" : ""}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

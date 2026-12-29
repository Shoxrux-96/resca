import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { Button, colors, styles } from "./ui";
import { tr } from "./i18n";

const pad = (n: number) => String(n).padStart(2, "0");
// Mahalliy sana (toISOString kunni bir kunga surib yuborishi mumkin)
const toText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const date = value ? new Date(`${value}T12:00:00`) : new Date();
  const ios = Platform.OS === "ios";
  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.input, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} style={{ flex: 1, paddingVertical: 12 }} onPress={() => setOpen(true)}>
          <Text numberOfLines={1} style={{ fontSize: 16, color: value ? colors.text : colors.muted }}>{value || tr("Sana tanlang")}</Text>
        </Pressable>
        {value ? (
          <Pressable accessibilityLabel={tr("Sanani o'chirish")} hitSlop={10} onPress={() => { onChange(""); setOpen(false); }}>
            <Text style={{ color: colors.muted, fontSize: 18 }}>✕</Text>
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <>
          <DateTimePicker
            value={date}
            mode="date"
            display={ios ? "spinner" : "default"}
            onValueChange={(_, d) => { if (!ios) setOpen(false); onChange(toText(d)); }}
            onDismiss={() => setOpen(false)}
          />
          {ios ? <Button title={tr("Tayyor")} secondary onPress={() => { if (!value) onChange(toText(date)); setOpen(false); }} /> : null}
        </>
      ) : null}
    </View>
  );
}

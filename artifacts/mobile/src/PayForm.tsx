// To'lov maydonlari: naqd, karta, o'tkazma yoki aralash. Yetmagan qismi mijoz nomiga qarzga yoziladi
import { Pressable, Text, TextInput, View } from "react-native";

import { emptyPay, payment, type Pay } from "./cart";
import { Chips, Pair } from "./kit";
import { formatMoney } from "./money";
import { METHODS } from "./retail";
import { useLoad, useUser } from "./session";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

export type Customer = { id: number; name: string; phone: string | null; totalDebt: number };
const MODES = [...METHODS, ["mixed", tr("Aralash yoki qarz")]] as const;
const local = (phone: string | null) => (phone ?? "").replace(/\D/g, "").replace(/^998(?=\d{9}$)/, "").slice(0, 9);
const MONEY = { keyboardType: "decimal-pad", placeholder: "0" } as const;

export function Labeled({ label, value, onChange, ...extra }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; keyboardType?: "decimal-pad" | "phone-pad" }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={onChange} placeholderTextColor={colors.muted} autoCorrect={false} {...extra} />
    </View>
  );
}

export function PayForm({ pay, total, onChange }: { pay: Pay; total: number; onChange: (pay: Pay) => void }) {
  const { venueId } = useUser(), p = payment(pay, total);
  const customers = useLoad<Customer[]>(`/api/venues/${venueId}/customers`).data ?? [], name = pay.name.trim().toLowerCase();
  const found = name.length > 1 && !pay.customerId ? customers.filter(c => `${c.name} ${c.phone ?? ""}`.toLowerCase().includes(name)).slice(0, 5) : [];
  const set = (patch: Partial<Pay>) => onChange({ ...pay, ...patch });
  return (
    <>
      <Chips value={pay.mode} options={MODES} onChange={mode => onChange({ ...emptyPay, mode })} />
      {pay.mode === "cash" ? <Labeled label={tr("Mijoz bergan pul (qaytim uchun, ixtiyoriy)")} value={pay.cash} onChange={cash => set({ cash })} {...MONEY} /> : null}
      {pay.mode === "mixed" ? (
        <>
          <Labeled label={tr("Naqd")} value={pay.cash} onChange={cash => set({ cash })} {...MONEY} />
          <Labeled label={tr("Karta")} value={pay.card} onChange={card => set({ card })} {...MONEY} />
          <Labeled label={tr("O'tkazma")} value={pay.transfer} onChange={transfer => set({ transfer })} {...MONEY} />
          {p.debt > 0 ? (
            <>
              <Pair label={tr("Qarzga yoziladi")} value={p.debt} bold />
              <Labeled label={tr("Mijoz ismi *")} value={pay.name} onChange={v => set({ name: v, customerId: null })} placeholder={tr("Ism yoki telefon bilan qidiring")} />
              {found.map(c => (
                <Pressable key={c.id} accessibilityRole="button" onPress={() => set({ name: c.name, phone: local(c.phone), customerId: c.id })} style={[styles.card, { padding: 12 }]}>
                  <Text style={{ fontWeight: "600", color: colors.text }}>{c.name}</Text>
                  <Text style={styles.muted}>{c.phone ?? tr("telefonsiz")}{c.totalDebt > 0 ? ` ${tr("· qarzi {0}", formatMoney(c.totalDebt))}` : ""}</Text>
                </Pressable>
              ))}
              <Labeled label={tr("Mijoz telefoni * (+998 dan keyingi 9 raqam)")} value={pay.phone} onChange={v => set({ phone: local(v), customerId: null })} keyboardType="phone-pad" placeholder="90 123 45 67" />
            </>
          ) : null}
        </>
      ) : null}
      {p.change > 0 ? <Pair label={tr("Qaytim")} value={p.change} bold /> : null}
    </>
  );
}

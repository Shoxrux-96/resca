// Kunlik savdo va qarz undiruvi: do'kon bo'yicha va har bir hodim kesimida, to'lov turlari bilan
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Avatar, Empty, kit, type IconName } from "./kit";
import { formatMoney, type Amount } from "./money";
import { moneyOf, staffDay, type Collected, type Sale, type StaffMoney } from "./retail";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

function Part({ icon, color, label, value }: { icon: IconName; color: string; label: string; value: Amount }) {
  const zero = Number(value) === 0;
  return (
    <View style={[kit.row, { opacity: zero ? 0.5 : 1 }]}>
      <Ionicons name={icon} size={16} color={color} />
      <Text style={{ flex: 1, color: colors.text }}>{label}</Text>
      <Text style={{ color: colors.text, fontWeight: "600" }}>{formatMoney(value)}</Text>
    </View>
  );
}

function Block({ title, note, total, parts, strong }: { title: string; note?: string; total: Amount; parts: { cash: Amount; card: Amount; transfer: Amount; debt?: Amount }; strong?: boolean }) {
  return (
    <View style={{ gap: 7, borderRadius: 12, padding: 12, backgroundColor: strong ? "#FFECEC" : colors.bg }}>
      <View>
        <View style={kit.between}>
          <Text style={{ fontWeight: "700", color: colors.text }}>{title}</Text>
          <Text style={{ flex: 1, textAlign: "right", fontWeight: "800", fontSize: 16, color: strong ? colors.primaryText : colors.text }}>{formatMoney(total)}</Text>
        </View>
        {note ? <Text style={[styles.muted, { fontSize: 12 }]}>{note}</Text> : null}
      </View>
      <Part icon="cash-outline" color="#047857" label={tr("Naqd")} value={parts.cash} />
      <Part icon="card-outline" color="#1D4ED8" label={tr("Karta")} value={parts.card} />
      <Part icon="swap-horizontal-outline" color="#7E22CE" label={tr("O'tkazma")} value={parts.transfer} />
      {parts.debt !== undefined ? <Part icon="time-outline" color="#B45309" label={tr("Qarzga berilgan")} value={parts.debt} /> : null}
    </View>
  );
}

export function MoneyBlocks({ money: m }: { money: StaffMoney }) {
  return (
    <>
      <Block title={tr("Savdo")} note={tr("{0} ta sotuv{1}", m.count, m.returns ? tr(", vozvrat {0} ayirilgan", formatMoney(m.returned)) : "")} total={m.sold.total} parts={m.sold} />
      <Block title={tr("Qarz undiruvi")} total={m.collected.total} parts={m.collected} />
      <Block strong title={tr("Jami tushgan pul")} note={tr("savdo va undirilgan qarz")} total={m.received.total} parts={m.received} />
    </>
  );
}

function StaffCard({ row, me, expanded }: { row: StaffMoney & { name: string }; me: boolean; expanded: boolean }) {
  const [open, setOpen] = useState(expanded);
  return (
    <View style={[styles.card, { gap: 10, padding: 14 }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[kit.row, { gap: 12 }]}>
        <Avatar name={row.name} size={42} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={kit.bold}>{row.name}{me ? ` ${tr("(siz)")}` : ""}</Text>
          <Text style={styles.muted}>{tr("Savdo:")}{" "}<Text style={{ color: colors.text, fontWeight: "700" }}>{formatMoney(row.sold.total)}</Text></Text>
          <Text style={styles.muted}>{tr("Qarz undirdi:")}{" "}<Text style={{ color: colors.text, fontWeight: "700" }}>{formatMoney(row.collected.total)}</Text></Text>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.muted} />
      </Pressable>
      {open ? <MoneyBlocks money={row} /> : null}
    </View>
  );
}

/** `expanded` — hodim kartalari ochiq turadi (Sotuvlar sahifasida). */
export function StaffMoneyList({ sales, collectors, userId, expanded = false }: { sales: Sale[]; collectors: Collected[]; userId: number; expanded?: boolean }) {
  const rows = staffDay(sales, collectors);
  if (!rows.length) return <Empty>{tr("Bu kunda savdo ham, qarz undiruvi ham yo'q")}</Empty>;
  return (
    <>
      <View style={[styles.card, { gap: 10, padding: 14 }]}>
        <Text style={kit.bold}>{tr("Korxona bo'yicha jami")}</Text>
        <MoneyBlocks money={moneyOf(sales, collectors)} />
      </View>
      <Text style={kit.heading}>{tr("Hodimlar bo'yicha ({0})", rows.length)}</Text>
      {rows.map(r => <StaffCard key={String(r.id)} row={r} me={r.id === userId} expanded={expanded} />)}
    </>
  );
}

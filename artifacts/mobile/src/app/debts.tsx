import { useState } from "react";
import { Alert, FlatList, Text, TextInput, View } from "react-native";

import { call, Chips, Empty, kit, SearchBox, Small, Waiting } from "../kit";
import { exactSum, formatMoney } from "../money";
import { num } from "../product-form";
import { METHODS, type Method } from "../retail";
import { useLoad, useSend, useUser } from "../session";
import { Sheet } from "../Sheet";
import { Button, colors, styles } from "../ui";
import { tr } from "../i18n";

type Customer = { id: number; name: string; phone: string | null; totalDebt: number };

export default function Debts() {
  const { venueId } = useUser();
  const { send, busy } = useSend();
  const { data, error, load, refresh, refreshing } = useLoad<Customer[]>(`/api/venues/${venueId}/customers`);
  const [only, setOnly] = useState<"debt" | "all">("debt");
  const [search, setSearch] = useState("");
  const [paying, setPaying] = useState<Customer | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [problem, setProblem] = useState("");
  if (!data) return <Waiting error={error} onRetry={load} />;

  const q = search.trim().toLowerCase();
  const list = data.filter(c => (only === "all" || c.totalDebt > 0) && (!q || `${c.name} ${c.phone ?? ""}`.toLowerCase().includes(q))).sort((a, b) => b.totalDebt - a.totalDebt);
  const pay = async () => {
    const sum = num(amount);
    if (!paying || !sum) return setProblem(tr("Summani yozing"));
    if (sum > paying.totalDebt) return setProblem(tr("Qarzi {0}, undan ko'p olib bo'lmaydi", formatMoney(paying.totalDebt)));
    setProblem("");
    try {
      await send(`/api/venues/${venueId}/customers/${paying.id}/pay-debt`, { amount: sum, method });
      setPaying(null);
      load();
      Alert.alert(tr("To'lov yozildi"), `${paying.name}: ${formatMoney(sum)}`);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: "row" }}><SearchBox value={search} onChange={setSearch} placeholder={tr("Ism yoki telefon")} /></View>
        <Chips value={only} options={[["debt", tr("Qarzi bor")], ["all", tr("Hamma mijozlar")]]} onChange={setOnly} />
        <Text style={kit.bold}>{tr("Jami qarz:")}{" "}{formatMoney(exactSum(data.map(c => c.totalDebt)))}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <FlatList data={list} keyExtractor={c => String(c.id)} contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 8 }} refreshing={refreshing} onRefresh={refresh} ListEmptyComponent={<Empty>{tr("Mijoz yo'q")}</Empty>}
        renderItem={({ item: c }) => (
          <View style={[styles.card, { gap: 8 }]}>
            <View style={kit.between}>
              <Text style={{ flex: 1, fontWeight: "600", fontSize: 16, color: colors.text }}>{c.name}</Text>
              <Text style={{ fontWeight: "700", color: c.totalDebt > 0 ? colors.danger : "#047857" }}>{c.totalDebt > 0 ? formatMoney(c.totalDebt) : tr("Qarzi yo'q")}</Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {c.phone ? <Small title={c.phone} icon="call-outline" onPress={() => call(c.phone!)} /> : null}
              {c.totalDebt > 0 ? <Small title={tr("To'lov olish")} solid onPress={() => { setPaying(c); setAmount(""); setMethod("cash"); setProblem(""); }} /> : null}
            </View>
          </View>
        )} />
      {paying ? (
        <Sheet title={tr("Qarz to'lovi: {0}", paying.name)} onClose={() => { if (!busy) setPaying(null); }} footer={<>{problem ? <Text style={styles.error}>{problem}</Text> : null}<Button title={tr("To'lovni yozish")} loading={busy} onPress={pay} /></>}>
          <Text style={kit.bold}>{tr("Qarzi: {0}", formatMoney(paying.totalDebt))}</Text>
          <TextInput accessibilityLabel={tr("Olingan pul")} placeholder={tr("Olingan pul")} placeholderTextColor={colors.muted} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} style={styles.input} />
          <Small title={tr("Hammasini to'ladi")} onPress={() => setAmount(String(paying.totalDebt))} />
          <Chips value={method} options={METHODS} onChange={setMethod} />
        </Sheet>
      ) : null}
    </View>
  );
}

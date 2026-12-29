import { useState } from "react";
import { Alert, Pressable, Switch, Text, TextInput, View } from "react-native";

import { Chips, Pair, Small, kit } from "./kit";
import { exactSum, formatMoney, formatNumber } from "./money";
import { num } from "./product-form";
import { checkNumber, leftToReturn, METHODS, refundOf, type Method, type Sale } from "./retail";
import { useSend } from "./session";
import { Sheet } from "./Sheet";
import { colors, styles } from "./ui";
import { tr, trv } from "./i18n";

const REASONS = ["Mijozga yoqmadi", "Yaroqsiz yoki singan", "Muddati o'tgan", "Adashib sotilgan"];

export function ReturnSheet({ sale, onClose, onDone }: { sale: Sale; onClose: () => void; onDone: () => void }) {
  const { send, busy } = useSend();
  const items = sale.items.filter(i => leftToReturn(i) > 0);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [spoiled, setSpoiled] = useState<Record<number, boolean>>({});
  const [method, setMethod] = useState<Method>("cash");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const wrong = items.find(i => qty[i.id]?.trim() && num(qty[i.id]) === null);
  const chosen = items.map(item => ({ item, n: num(qty[item.id] ?? "") ?? 0 })).filter(c => c.n > 0);
  const tooMuch = chosen.find(c => c.n > leftToReturn(c.item));
  const blocker = wrong ? tr("\"{0}\": miqdorni raqam bilan yozing", wrong.productName) : !chosen.length ? tr("Qaytgan miqdorni yozing")
    : tooMuch ? tr("\"{0}\": ko'pi bilan {1}", tooMuch.item.productName, formatNumber(leftToReturn(tooMuch.item)))
    : !reason.trim() ? tr("Sababini yozing") : null;

  const submit = async () => {
    setError("");
    try {
      const done = await send<Sale>(`/api/venues/${sale.venueId}/retail/sales/${sale.id}/returns`, {
        method, reason: reason.trim(), items: chosen.map(c => ({ itemId: c.item.id, quantity: c.n, restock: !spoiled[c.item.id] })),
      });
      const money = exactSum([[done.cashAmount, -1], [done.cardAmount, -1], [done.transferAmount, -1]]);
      Alert.alert(tr("Vozvrat yozildi"), [
        Number(money) > 0 && tr("Mijozga qaytaring: {0} ({1})", formatMoney(money), METHODS.find(m => m[0] === method)![1].toLowerCase()),
        done.debtAmount < 0 && tr("Qarzidan ayirildi: {0}", formatMoney(-done.debtAmount)),
      ].filter(Boolean).join("\n"));
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Sheet title={tr("Vozvrat: chek {0}", checkNumber(sale.id))} onClose={() => { if (!busy) onClose(); }} footer={
      <>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pair label={tr("Mijozga qaytadi")} value={exactSum(chosen.map(c => refundOf(c.item, Math.min(c.n, leftToReturn(c.item)))))} bold />
        <Small title={busy ? tr("Yozilmoqda...") : blocker ?? tr("Vozvratni yozish")} solid disabled={busy || !!blocker} onPress={submit} />
      </>
    }>
      <Text style={styles.muted}>{tr("Tovar omborga qaytadi, puli bugungi tushumdan ayiriladi.")}</Text>
      {items.map(i => (
        <View key={i.id} style={[styles.card, { padding: 12, gap: 8 }]}>
          <Text style={{ fontWeight: "600", color: colors.text }}>{i.productName}</Text>
          <View style={kit.row}>
            <TextInput accessibilityLabel={tr("{0} soni", i.productName)} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.muted} value={qty[i.id] ?? ""}
              onChangeText={v => setQty(q => ({ ...q, [i.id]: v }))} style={[styles.input, { flex: 1 }]} />
            <Small title={tr("Hammasi: {0}", formatNumber(leftToReturn(i)))} onPress={() => setQty(q => ({ ...q, [i.id]: String(leftToReturn(i)) }))} />
          </View>
          {num(qty[i.id] ?? "") ? (
            <View style={kit.between}>
              <Text style={{ flex: 1, color: colors.text }}>{tr("Yaroqsiz, omborga qaytmasin")}</Text>
              <Switch accessibilityLabel={tr("{0} yaroqsiz", i.productName)} value={!!spoiled[i.id]} onValueChange={v => setSpoiled(s => ({ ...s, [i.id]: v }))} trackColor={{ true: colors.primary }} />
            </View>
          ) : null}
        </View>
      ))}
      <TextInput accessibilityLabel={tr("Qaytarish sababi")} placeholder={tr("Qaytarish sababi *")} placeholderTextColor={colors.muted} maxLength={500} value={reason} onChangeText={setReason} style={styles.input} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {REASONS.map(r => <Pressable key={r} accessibilityRole="button" onPress={() => setReason(r)} style={[kit.chip, reason === r && { borderColor: colors.primary }]}><Text style={{ color: reason === r ? colors.primaryText : colors.text }}>{trv(r)}</Text></Pressable>)}
      </View>
      <Text style={kit.heading}>{tr("Pul qanday qaytariladi?")}</Text>
      <Chips value={method} options={METHODS} onChange={setMethod} />
      {sale.debtAmount > 0 ? <Text style={styles.muted}>{tr("Avval shu savdoning to'lanmagan qarzi yopiladi, ortgani mijozga beriladi.")}</Text> : null}
    </Sheet>
  );
}

// Kafe kassasi: hisob to'lovi. Javob kelmay qolsa aynan shu to'lov qayta yuboriladi, server uni ikki marta yozmaydi
import { useState } from "react";
import { Alert, Text, View } from "react-native";

import type { ApiError } from "./api";
import { cafePayment } from "./cafe";
import { emptyPay, payment } from "./cart";
import { kit } from "./kit";
import { formatMoney, formatNumber } from "./money";
import { PayForm, type Customer } from "./PayForm";
import { useSend, useUser } from "./session";
import { Sheet } from "./Sheet";
import { Button, colors, styles } from "./ui";
import { tr } from "./i18n";

export type Paid = ReturnType<typeof cafePayment> & { customerName: string | null };

export function PaySheet<T>({ title, total, service = 0, path, extra, lines, warn, onPaid, onClose }: {
  title: string; total: number; /** Xizmat haqi, total ichida */ service?: number; path: string; /** To'lovdan tashqari yuboriladigan maydonlar */ extra?: object; lines: { name: string; quantity: number; total: number }[]; warn?: string;
  onPaid: (answer: T, paid: Paid, change: number) => void; onClose: () => void;
}) {
  const { venueId } = useUser(), { send, busy } = useSend();
  const [pay, setPay] = useState(emptyPay);
  const [problem, setProblem] = useState("");
  const [unsure, setUnsure] = useState<{ body: object; paid: Paid; change: number } | null>(null);
  const p = payment(pay, total);
  const submit = async () => {
    setProblem("");
    let sent = unsure, paying = !!unsure;
    try {
      if (!sent) {
        let customerId = p.debt > 0 ? pay.customerId : null;
        if (p.debt > 0 && !customerId) {
          customerId = (await send<Customer>(`/api/venues/${venueId}/customers`, { name: pay.name.trim(), phone: `+998${pay.phone}` })).id;
          setPay({ ...pay, customerId }); // to'lov o'tmasa, mijoz ikkinchi marta yozilmasin
        }
        const parts = cafePayment(pay, total);
        sent = { body: { ...extra, ...parts, customerId }, paid: { ...parts, customerName: customerId ? pay.name.trim() : null }, change: p.change };
        paying = true;
      }
      onPaid(await send<T>(path, sent.body), sent.paid, sent.change);
    } catch (e) {
      const err = e as ApiError, lost = paying && (err.status === 0 || err.status >= 500);
      setUnsure(lost ? sent : null);
      setProblem(lost ? tr("Javob kelmadi, to'lov yozilgan yoki yozilmagan bo'lishi mumkin. \"Qayta yuborish\"ni bosing: to'lov ikki marta yozilmaydi.") : err.message);
    }
  };
  const close = () => {
    if (busy) return;
    if (!unsure) return onClose();
    Alert.alert(tr("To'lov yozilganmi?"), tr("Yopishdan oldin \"Qayta yuborish\"ni bosgan ma'qul. Yopsangiz, \"Bugungi sotuvlar\"dan shu to'lov yozilganini tekshiring."), [{ text: tr("Ortga"), style: "cancel" }, { text: tr("Yopish"), style: "destructive", onPress: onClose }]);
  };
  return (
    <Sheet title={title} onClose={close} footer={
      <>
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        <View style={kit.between}><Text style={kit.bold}>{tr("Jami")}</Text><Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>{formatMoney(total)}</Text></View>
        {!unsure && p.error ? <Text style={[styles.muted, { textAlign: "center", paddingVertical: 12 }]}>{p.error}</Text> : <Button title={unsure ? tr("Qayta yuborish") : tr("Pul olindi")} loading={busy} onPress={submit} />}
      </>
    }>
      {warn ? <View style={{ backgroundColor: "#FEF3C7", borderRadius: 10, padding: 12 }}><Text style={{ color: "#92400E", fontWeight: "600" }}>{warn}</Text></View> : null}
      <View style={[styles.card, { padding: 14 }]}>
        {lines.map((l, i) => <View key={i} style={kit.between}><Text style={{ flex: 1, color: colors.text }}>{formatNumber(l.quantity)}× {l.name}</Text><Text style={styles.muted}>{formatMoney(l.total)}</Text></View>)}
        {service ? <View style={kit.between}><Text style={{ flex: 1, color: colors.text }}>{tr("Xizmat haqi")}</Text><Text style={styles.muted}>{formatMoney(service)}</Text></View> : null}
      </View>
      {unsure ? <Text style={styles.muted}>{tr("To'lov javobi kutilmoqda. Shu paytda uni o'zgartirib bo'lmaydi.")}</Text> : <><Text style={kit.heading}>{tr("Pul qanday olindi?")}</Text><PayForm pay={pay} total={total} onChange={setPay} /></>}
    </Sheet>
  );
}

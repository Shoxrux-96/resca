// Yuk xati qog'oz blanka ko'rinishida: saytdagi waybill-dialog.tsx bilan bir xil hujjat
import { Platform, StyleSheet, Text, View } from "react-native";

import { Small } from "./kit";
import { formatNumber } from "./money";
import { printWaybill, ruDate } from "./print";
import { Sheet } from "./Sheet";
import type { Doc } from "./waybill";
import { tr } from "./i18n";

const serif = Platform.select({ ios: "Times New Roman", default: "serif" });
const COLS = [{ flex: 6 }, { flex: 31 }, { flex: 12 }, { flex: 13 }, { flex: 18 }, { flex: 20 }];
const HEAD = [["№"], [tr("Nomi"), "Наименование"], [tr("Uch.bir"), "Ед.изм."], [tr("Soni"), "Кол-во"], [tr("Narxi"), "Цена"], [tr("Summasi"), "Сумма"]];
const MIN_ROWS = 10; // telefonda; chop etilganda qog'ozdagidek 21 qator chiqadi

function Line({ label, value }: { label: string; value: string | null }) {
  return <View style={doc.line}><Text style={doc.text}>{label}</Text><Text style={[doc.text, doc.value]}>{value}</Text></View>;
}

export function WaybillDoc({ doc: d }: { doc: Doc }) {
  const rows = Array.from({ length: Math.max(MIN_ROWS, d.items.length) }, (_, i) => d.items[i]);
  return (
    <View style={doc.paper}>
      <Text style={[doc.text, { textAlign: "right" }]}>{d.docDate ? `${ruDate(d.docDate)} г.` : ""}</Text>
      <Text style={doc.title}>YUK XATI/НАКЛАДНАЯ № {d.number ?? "____"}</Text>
      {d.number ? null : <Text style={doc.hint}>{tr("raqami yuborilganda beriladi")}</Text>}
      <Line label="Kimdan/От кого" value={d.fromName} />
      <Line label="Kimga/Кому" value={d.toName} />
      <View style={doc.table}>
        <View style={doc.row}>{HEAD.map((h, k) => <View key={k} style={[doc.cell, COLS[k]]}><Text style={doc.head}>{h.join("\n")}</Text></View>)}</View>
        {rows.map((it, i) => {
          const cells = it ? [i + 1, it.name, it.unit, formatNumber(it.quantity), formatNumber(it.unitPrice), formatNumber(it.total)] : [i + 1, "", "", "", "", ""];
          return <View key={i} style={doc.row}>{cells.map((v, k) => <View key={k} style={[doc.cell, COLS[k]]}><Text style={[doc.small, { textAlign: k === 1 ? "left" : k > 2 ? "right" : "center" }]}>{v}</Text></View>)}</View>;
        })}
        <View style={doc.row}>
          <View style={[doc.cell, { flex: 62 }]}><Text style={[doc.small, { textAlign: "right", fontWeight: "700" }]}>Jami/Итого</Text></View>
          <View style={[doc.cell, { flex: 38 }]}><Text style={[doc.small, { textAlign: "right", fontWeight: "700", fontSize: 13 }]}>{formatNumber(d.total)}</Text></View>
        </View>
      </View>
      <Line label="Berdim/Отпустил" value={d.releasedBy} />
      <Line label="Oldim/Получил" value={d.receivedBy || (d.number ? "" : tr("do'kon qabul qilganda"))} />
    </View>
  );
}

export function WaybillSheet({ doc: d, onClose }: { doc: Doc; onClose: () => void }) {
  return (
    <Sheet title={tr("Yuk xati № {0}", d.number)} onClose={onClose} footer={<Small title={tr("Chop etish / PDF")} icon="print-outline" solid onPress={() => printWaybill(d)} />}>
      <WaybillDoc doc={d} />
    </Sheet>
  );
}

const doc = StyleSheet.create({
  paper: { backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 18, gap: 8, borderRadius: 4, elevation: 3, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  text: { fontFamily: serif, fontSize: 14, color: "#111" },
  title: { fontFamily: serif, fontSize: 17, fontWeight: "700", textAlign: "center", color: "#111" },
  hint: { textAlign: "center", fontSize: 11, color: "#6B7280", marginTop: -6 },
  line: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  value: { flex: 1, borderBottomWidth: 1, borderColor: "#111", paddingHorizontal: 4, minHeight: 20 },
  table: { borderTopWidth: 1, borderLeftWidth: 1, borderColor: "#111", marginTop: 4 },
  row: { flexDirection: "row" },
  cell: { flexBasis: 0, borderRightWidth: 1, borderBottomWidth: 1, borderColor: "#111", paddingHorizontal: 3, paddingVertical: 4, minHeight: 26, justifyContent: "center" },
  head: { fontFamily: serif, fontSize: 9.5, textAlign: "center", color: "#111" },
  small: { fontFamily: serif, fontSize: 11.5, color: "#111" },
});

// Chop etish yoki PDF qilib saqlash: telefonning o'z oynasi ochiladi. Ko'rinishi saytdagi bilan bir xil
import * as Print from "expo-print";
import { Alert } from "react-native";

import { formatMoney, formatNumber, type Amount } from "./money";
import { lineText, type ReceiptOrder } from "./order-form";
import type { Doc } from "./waybill";
import { tr } from "./i18n";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const ruDate = (iso: string) => iso.split("-").reverse().join(".");
const PAPER_ROWS = 21; // qog'oz blankadagi qatorlar soni

async function print(title: string, css: string, body: string) {
  try {
    await Print.printAsync({ html: `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>*{box-sizing:border-box}${css}</style></head><body>${body}</body></html>` });
  } catch (e) {
    // iPhone'da oyna yopilsa ham xato keladi, u xato emas
    if (!/did not complete|cancel/i.test(String((e as Error).message))) Alert.alert(tr("Chop etib bo'lmadi"), (e as Error).message);
  }
}

export function printOrder(o: ReceiptOrder, shop: string, when: string) {
  const row = (a: string, b: string) => `<div class="r"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
  return print(tr("Buyurtma cheki"), "@page{size:80mm auto;margin:0}body{margin:0;width:80mm;padding:4mm;font:13px/1.35 'Courier New',monospace;color:#000}.c{text-align:center}.d{border-top:1px dashed #888;margin:5px 0}.r{display:flex;justify-content:space-between;gap:8px}.r b{white-space:nowrap}", `
    <div class="c"><b>${esc(shop)}</b></div><div class="c">${tr("Buyurtma №")} ${o.id ?? ""}</div><div class="c">${esc(when)}</div><div class="d"></div>
    <div>${tr("Mijoz:")} ${esc(o.name)}</div><div>${tr("Tel:")} ${esc(o.phone)}</div><div>${o.deliveryType === "delivery" ? tr("Manzil: {0}", esc(o.address || tr("lokatsiya bo'yicha"))) : tr("O'zi olib ketadi")}</div>
    ${o.notes ? `<div>${tr("Izoh:")} ${esc(o.notes)}</div>` : ""}<div class="d"></div>
    ${o.items.map(i => `<div>${esc(i.name)}</div>${row(lineText(i), formatNumber(i.total))}`).join("")}<div class="d"></div>${row(tr("JAMI"), formatMoney(o.totalAmount))}`);
}

export function printWaybill(d: Doc) {
  const rows = Array.from({ length: Math.max(PAPER_ROWS, d.items.length) }, (_, i) => {
    const it = d.items[i];
    return `<tr><td class="c">${i + 1}</td><td>${esc(it?.name)}</td><td class="c">${esc(it?.unit)}</td>${[it?.quantity, it?.unitPrice, it?.total].map(v => `<td class="r">${v === undefined ? "" : esc(formatNumber(v))}</td>`).join("")}</tr>`;
  }).join("");
  const line = (label: string, value: string | null) => `<div class="l"><b>${label}</b><span>${esc(value)}</span></div>`;
  return print(tr("Yuk xati {0}", d.number ?? ""), `@page{size:A4;margin:14mm}body{font:12pt "Times New Roman",serif;color:#000;margin:0}
    .d{text-align:right;margin-bottom:4mm}h1{font-size:16pt;text-align:center;margin:0 0 5mm}
    .l{display:flex;gap:2mm;margin-bottom:3mm}.l b{font-weight:400;white-space:nowrap}.l span{flex:1;border-bottom:1px solid #000;padding-left:2mm;min-height:6mm}
    table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #000;padding:1mm 1.5mm;height:8mm;font-size:11pt;overflow-wrap:anywhere}
    th{font-weight:400;font-size:10pt;line-height:1.15}tr{break-inside:avoid}thead{display:table-header-group}.t td{font-weight:700}.c{text-align:center}.r{text-align:right}
    .s{display:flex;gap:12mm;margin-top:10mm}.s .l{flex:1}`, `
    <div class="d">${esc(ruDate(d.docDate))} г.</div><h1>YUK XATI/НАКЛАДНАЯ № ${esc(d.number)}</h1>${line("Kimdan/От кого", d.fromName)}${line("Kimga/Кому", d.toName)}
    <table><colgroup><col style="width:5%"><col style="width:36%"><col style="width:11%"><col style="width:14%"><col style="width:16%"><col style="width:18%"></colgroup>
    <thead><tr><th>№</th><th>${tr("Nomi")}<br>Наименование</th><th>${tr("Uch.bir")}<br>Ед.изм.</th><th>${tr("Soni")}<br>Кол-во</th><th>${tr("Narxi")}<br>Цена</th><th>${tr("Summasi")}<br>Сумма</th></tr></thead>
    <tbody>${rows}<tr class="t"><td class="r" colspan="5">Jami/Итого</td><td class="r">${esc(formatNumber(d.total))}</td></tr></tbody></table>
    <div class="s">${line("Berdim/Отпустил", d.releasedBy)}${line("Oldim/Получил", d.receivedBy)}</div>`);
}

export type PrintTable = [title: string, head: string[], rows: string[][]];
export function printTables(title: string, tables: PrintTable[]) {
  const cells = (row: string[], tag: string) => row.map(v => `<${tag}>${esc(v)}</${tag}>`).join("");
  return print(title, `@page{size:A4;margin:14mm}body{font:11pt Arial,sans-serif;color:#000;margin:0}h1{font-size:15pt;margin:0}h2{font-size:12pt;margin:6mm 0 2mm}
    table{width:100%;border-collapse:collapse}td,th{border:1px solid #777;padding:1.2mm 2mm;text-align:left;font-size:10pt}tr{break-inside:avoid}`,
    `<h1>${esc(title)}</h1>${tables.filter(t => t[2].length).map(([name, head, rows]) => `<h2>${esc(name)}</h2><table><thead><tr>${cells(head, "th")}</tr></thead><tbody>${rows.map(r => `<tr>${cells(r, "td")}</tr>`).join("")}</tbody></table>`).join("")}`);
}
export const countSum = (count: number, sum: Amount) => (count ? tr("{0} ({1} ta)", formatNumber(sum), count) : "—");

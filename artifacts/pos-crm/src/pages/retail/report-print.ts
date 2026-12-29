import { tr, trv } from "@/lib/i18n";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = (v: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(v);
const PERIODS: Record<string, string> = { daily: tr("Kunlik"), weekly: tr("Haftalik"), monthly: tr("Oylik"), yearly: tr("Yillik") };

function table(title: string, head: string[], rows: unknown[][]) {
  if (!rows.length) return "";
  const cells = (row: unknown[], tag: string) => row.map(v => `<${tag}>${esc(v)}</${tag}>`).join("");
  return `<h2>${esc(title)}</h2><table><thead><tr>${cells(head, "th")}</tr></thead><tbody>${rows.map(r => `<tr>${cells(r, "td")}</tr>`).join("")}</tbody></table>`;
}

function openPrint(title: string, content: string) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:A4;margin:14mm}body{font:11pt Arial,sans-serif;color:#000;margin:0}
    h1{font-size:15pt;margin:0 0 2mm}h2{font-size:12pt;margin:6mm 0 2mm;break-after:avoid}
    table{width:100%;border-collapse:collapse}td,th{border:1px solid #777;padding:1.2mm 2mm;text-align:left;font-size:10pt}
    tr{break-inside:avoid}thead{display:table-header-group}.ai{white-space:pre-wrap}.muted{color:#555;font-size:9pt}
  </style></head><body>${content}</body></html>`;

  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = html;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return;
    win.onafterprint = () => setTimeout(() => frame.remove(), 0);
    win.focus();
    win.print();
  };
  document.body.appendChild(frame);
}

const dmy = (iso: string) => iso.split("-").reverse().join(".");

export function periodLabel(period: string, range: { from: string; to: string; current: boolean }) {
  if (period === "daily") return dmy(range.from);
  if (period === "monthly") return dmy(range.from.slice(0, 7));
  if (period === "yearly") return range.from.slice(0, 4);
  return `${dmy(range.from)} – ${dmy(range.to)}`;
}

export type AdviceReport = {
  summary: string;
  findings: { kind: "yaxshi" | "muammo" | "malumot"; title: string; detail: string }[];
  actions: { priority: "yuqori" | "orta" | "past"; title: string; reason: string }[];
  model?: string;
};

function adviceHtml(title: string, a?: AdviceReport) {
  if (!a) return "";
  const list = (rows: string[]) => rows.length ? `<ol>${rows.map(r => `<li>${r}</li>`).join("")}</ol>` : "";
  return `<h2>${esc(title)}</h2><div class="ai">${esc(a.summary)}</div>
    ${list(a.findings.map(f => `<b>${esc(f.title)}.</b> ${esc(f.detail)}`))}
    ${a.actions.length ? tr("<h2>Nima qilish kerak</h2>") : ""}${list(a.actions.map(x => `<b>${esc(x.title)}.</b> ${esc(x.reason)}`))}
    <div class="muted">${tr("Bu qismni sun'iy intellekt yozgan, xulosalari xato bo'lishi mumkin.")}</div>`;
}

const URGENCY: Record<string, string> = { today: tr("Bugun"), week: tr("Shu hafta"), later: tr("Keyinroq"), decide: tr("O'zingiz hal qiling") };

function purchaseTable(stock: any) {
  return table(tr("Xarid ro'yxati"), [tr("Mahsulot"), tr("Qachon"), tr("Qoldiq"), tr("Olish kerak"), tr("Ta'minotchi"), tr("Taxminiy summa (so'm)")],
    stock.orderSuggestions.map((s: any) => [s.itemName, URGENCY[s.urgency], `${num(s.currentQty)} ${trv(s.unit)}`,
      s.suggestedQty == null ? "" : `${num(s.suggestedQty)} ${trv(s.unit)}`, s.supplier ?? "", s.estimatedCost == null ? "" : num(s.estimatedCost)]))
    + (stock.orderSuggestions.length ? `<p><b>${tr("Jami taxminan:")} ${esc(num(stock.orderTotal))} ${tr("so'm")}</b></p>` : "");
}

function expiringTable(stock: any) {
  return table(tr("Muddati yaqin yoki o'tgan"), [tr("Mahsulot"), tr("Miqdor"), tr("Muddat"), tr("Holat")], stock.expiring.map((e: any) =>
    [e.itemName, `${num(e.currentQty)} ${trv(e.unit)}`, e.expiryDate.split("-").reverse().join("."), e.daysLeft < 0 ? tr("Muddati o'tgan") : tr("{0} kun qoldi", e.daysLeft)]));
}

const header = (title: string) => `<h1>${esc(title)}</h1><div class="muted">${tr("Tayyorlandi:")} ${esc(new Date().toLocaleString("ru-RU"))}</div>`;

/** Hisobotni A4 ko'rinishida ochadi; chop etish oynasida "PDF sifatida saqlash" tanlanadi. */
export function printReport(venueName: string, period: string, report: any, stock: any | null, sales: any | null, advice?: AdviceReport) {
  const m = report.metrics;
  const title = tr("{0} — {1} hisobot, {2}", venueName, PERIODS[period], periodLabel(period, report.period));
  const sold = (list: any[]) => list.map(p => [p.name, `${num(p.quantity)} ${trv(p.unit)}`, num(p.revenue), p.costKnown ? num(p.profit) : tr("tan narxi yo'q")]);
  const goods = [tr("Mahsulot"), tr("Miqdor"), tr("Tushum (so'm)"), tr("Foyda (so'm)")];
  openPrint(title, `${header(title)}
  ${table(tr("Ko'rsatkichlar"), [tr("Jami savdo (so'm)"), tr("Sotuvlar soni"), tr("O'rtacha chek (so'm)"), tr("Foyda, xarajatlarsiz (so'm)")],
    [[num(m.totalRevenue), m.totalOrders, num(m.avgCheck), num(m.profit)]])}
  ${report.unknownCost.length ? `<p class="muted">${tr("Tan narxi yozilmagan mahsulotlar bor ({0} ta), foyda haqiqatdan ko'p ko'rinadi.", report.unknownCost.length)}</p>` : ""}
  ${report.period.current ? `<p class="muted">${tr("Davr hali tugamagan, raqamlar hozirgi holatga.")}</p>` : ""}
  ${table(tr("Oylar kesimida"), [tr("Oy"), tr("Tushum (so'm)"), tr("Foyda (so'm)"), tr("Sotuvlar soni")],
    report.months.map((x: any) => [x.month.split("-").reverse().join("."), num(x.revenue), num(x.profit), x.orders]))}
  ${adviceHtml(tr("AI hisobot"), advice)}
  ${table(tr("Eng ko'p sotilgan"), goods, sold(report.topProducts))}
  ${table(tr("Sust sotilgan"), goods, sold(report.slowProducts))}
  ${table(tr("30 kunda sotilmagan"), [tr("Mahsulot")], report.unsoldProducts.map((n: string) => [n]))}
  ${!sales ? "" : table(tr("Keyingi 7 kun prognozi"), [tr("Sana"), tr("Taxminiy tushum (so'm)")], sales.forecast.map((d: any) => [d.date.split("-").reverse().join("."), num(d.predicted)]))}
  ${sales?.model ? `<p class="muted">${tr("Usul:")} ${esc(sales.model.name)}${sales.model.errorPct == null ? "" : tr(", o'tgan kunlardagi o'rtacha xatosi {0}%", num(sales.model.errorPct))}</p>` : ""}
  ${stock ? purchaseTable(stock) + expiringTable(stock) : ""}`);
}

export function printPurchaseList(venueName: string, stock: any, advice?: AdviceReport) {
  const title = tr("{0} — Xarid ro'yxati {1}", venueName, new Date().toLocaleDateString("ru-RU"));
  openPrint(title, `${header(title)}${purchaseTable(stock)}${expiringTable(stock)}${adviceHtml(tr("AI xarid rejasi"), advice)}`);
}

/** Ta'minotchining davr hisoboti: tayyor jadvallar [sarlavha, ustunlar, qatorlar]. */
export function printTables(title: string, tables: [string, string[], unknown[][]][]) {
  openPrint(title, header(title) + tables.map(t => table(...t)).join(""));
}

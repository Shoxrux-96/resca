const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = (v: number) => new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 2 }).format(v);
const PERIODS: Record<string, string> = { daily: "Kunlik", weekly: "Haftalik", monthly: "Oylik", yearly: "Yillik" };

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
    ${a.actions.length ? "<h2>Nima qilish kerak</h2>" : ""}${list(a.actions.map(x => `<b>${esc(x.title)}.</b> ${esc(x.reason)}`))}
    <div class="muted">Bu qismni sun'iy intellekt yozgan, xulosalari xato bo'lishi mumkin.</div>`;
}

const URGENCY: Record<string, string> = { today: "Bugun", week: "Shu hafta", later: "Keyinroq", decide: "O'zingiz hal qiling" };

function purchaseTable(stock: any) {
  return table("Xarid ro'yxati", ["Mahsulot", "Qachon", "Qoldiq", "Olish kerak", "Ta'minotchi", "Taxminiy summa (so'm)"],
    stock.orderSuggestions.map((s: any) => [s.itemName, URGENCY[s.urgency], `${num(s.currentQty)} ${s.unit}`,
      s.suggestedQty == null ? "" : `${num(s.suggestedQty)} ${s.unit}`, s.supplier ?? "", s.estimatedCost == null ? "" : num(s.estimatedCost)]))
    + (stock.orderSuggestions.length ? `<p><b>Jami taxminan: ${esc(num(stock.orderTotal))} so'm</b></p>` : "");
}

function expiringTable(stock: any) {
  return table("Muddati yaqin yoki o'tgan", ["Mahsulot", "Miqdor", "Muddat", "Holat"], stock.expiring.map((e: any) =>
    [e.itemName, `${num(e.currentQty)} ${e.unit}`, e.expiryDate.split("-").reverse().join("."), e.daysLeft < 0 ? "Muddati o'tgan" : `${e.daysLeft} kun qoldi`]));
}

const header = (title: string) => `<h1>${esc(title)}</h1><div class="muted">Tayyorlandi: ${esc(new Date().toLocaleString("ru-RU"))}</div>`;

/** Hisobotni A4 ko'rinishida ochadi; chop etish oynasida "PDF sifatida saqlash" tanlanadi. */
export function printReport(venueName: string, period: string, report: any, stock: any | null, sales: any | null, advice?: AdviceReport) {
  const m = report.metrics;
  const title = `${venueName} — ${PERIODS[period]} hisobot, ${periodLabel(period, report.period)}`;
  const sold = (list: any[]) => list.map(p => [p.name, `${num(p.quantity)} ${p.unit}`, num(p.revenue), p.costKnown ? num(p.profit) : "tan narxi yo'q"]);
  const goods = ["Mahsulot", "Miqdor", "Tushum (so'm)", "Foyda (so'm)"];
  openPrint(title, `${header(title)}
  ${table("Ko'rsatkichlar", ["Jami savdo (so'm)", "Sotuvlar soni", "O'rtacha chek (so'm)", "Foyda, xarajatlarsiz (so'm)"],
    [[num(m.totalRevenue), m.totalOrders, num(m.avgCheck), num(m.profit)]])}
  ${report.unknownCost.length ? `<p class="muted">Tan narxi yozilmagan mahsulotlar bor (${report.unknownCost.length} ta), foyda haqiqatdan ko'p ko'rinadi.</p>` : ""}
  ${report.period.current ? `<p class="muted">Davr hali tugamagan, raqamlar hozirgi holatga.</p>` : ""}
  ${table("Oylar kesimida", ["Oy", "Tushum (so'm)", "Foyda (so'm)", "Sotuvlar soni"],
    report.months.map((x: any) => [x.month.split("-").reverse().join("."), num(x.revenue), num(x.profit), x.orders]))}
  ${adviceHtml("AI hisobot", advice)}
  ${table("Eng ko'p sotilgan", goods, sold(report.topProducts))}
  ${table("Sust sotilgan", goods, sold(report.slowProducts))}
  ${table("30 kunda sotilmagan", ["Mahsulot"], report.unsoldProducts.map((n: string) => [n]))}
  ${!sales ? "" : table("Keyingi 7 kun prognozi", ["Sana", "Taxminiy tushum (so'm)"], sales.forecast.map((d: any) => [d.date.split("-").reverse().join("."), num(d.predicted)]))}
  ${sales?.model ? `<p class="muted">Usul: ${esc(sales.model.name)}${sales.model.errorPct == null ? "" : `, o'tgan kunlardagi o'rtacha xatosi ${num(sales.model.errorPct)}%`}</p>` : ""}
  ${stock ? purchaseTable(stock) + expiringTable(stock) : ""}`);
}

export function printPurchaseList(venueName: string, stock: any, advice?: AdviceReport) {
  const title = `${venueName} — Xarid ro'yxati ${new Date().toLocaleDateString("ru-RU")}`;
  openPrint(title, `${header(title)}${purchaseTable(stock)}${expiringTable(stock)}${adviceHtml("AI xarid rejasi", advice)}`);
}

/** Ta'minotchining davr hisoboti: tayyor jadvallar [sarlavha, ustunlar, qatorlar]. */
export function printTables(title: string, tables: [string, string[], unknown[][]][]) {
  openPrint(title, header(title) + tables.map(t => table(...t)).join(""));
}

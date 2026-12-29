import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { isCountUnit } from "@/lib/stock";
import { ChevronDown, Plus, Printer, Save, Send } from "lucide-react";
import type { Product, Supplier, SupplierOrder } from "./supplier-orders";
import { tr, trv } from "@/lib/i18n";

const MIN_ROWS = 21; // qog'oz blankadagi qatorlar soni
const UNITS = ["dona", "kg", "gr", "litr", "ml", "metr", "sm", "quti", "blok", "pachka", "paket", "qop", "dasta", "o'ram", "komplekt"];

type Row = { productId: number | null; name: string; unit: string; quantity: string; unitPrice: string; /** Tanlangan mahsulotniki: ekranda ko'rinmaydi, do'kon qabul qilganda mahsulotni topishga yordam beradi. */ barcode: string };
/** Ta'minotchi yuk xati yubora oladigan korxona. */
export type Shop = { venueId: number; name: string; supplierName: string; address: string | null; phone: string | null;
  type: string | null; logoUrl: string | null; area: string | null; telegram: string | null; instagram: string | null;
  latitude: number | null; longitude: number | null;
};
type Goods = {
  name: string; unit: string | null; packUnit: string | null; packSize: number; barcode: string | null; inShop: boolean;
  sent: { unit: string | null; unitPrice: number; quantity: number; docDate: string | null }[];
};
type Doc = { number: string; docDate: string; supplierId: number | null; venueId: number | null; fromName: string; toName: string; releasedBy: string; receivedBy: string };

const emptyRow = (): Row => ({ productId: null, name: "", unit: "", quantity: "", unitPrice: "", barcode: "" });
const emptyDoc = (): Doc => ({ number: "", docDate: today(), supplierId: null, venueId: null, fromName: "", toName: "", releasedBy: "", receivedBy: "" });
const emptyRows = () => Array.from({ length: MIN_ROWS }, emptyRow);
const toNumber = (v: string) => Number(v.replace(/\s/g, "").replace(",", "."));
const fmtNum = (n: number, digits = 2) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(n);
const isEmpty = (r: Row) => !r.name.trim() && !r.quantity && !r.unitPrice;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const hasPack = (p: Product) => !!p.packUnit && p.packUnit !== p.unit && (p.packSize ?? 1) > 0;
/** Oxirgi kelgan partiya narxi: ta'minotchi narxi shunga yaqin bo'ladi. */
const lastCost = (p: Product) => p.lastCostPrice ?? p.costPrice ?? 0;
const costFor = (p: Product, unit: string) => {
  const base = lastCost(p) || p.price;
  return String(unit === p.packUnit && hasPack(p) ? Number((base * (p.packSize ?? 1)).toFixed(2)) : base);
};
/** 1 hujjat birligidagi asosiy birliklar soni (qadoqda pack_size). */
const unitSize = (p: Product, unit: string) => (unit === p.packUnit && hasPack(p) ? p.packSize ?? 1 : 1);
/** Kiritilgan narxning oldingi tan narxdan farqi va sotuv narxidan oshgan-oshmagani. */
const priceChange = (r: Row, p?: Product) => {
  const price = toNumber(r.unitPrice);
  if (!p || !r.unitPrice || !(price >= 0)) return null;
  const size = unitSize(p, r.unit);
  const old = Number((lastCost(p) * size).toFixed(2));
  const diff = old > 0 ? Number((price - old).toFixed(2)) : 0;
  const loss = p.price > 0 && price >= Number((p.price * size).toFixed(2));
  return diff || loss ? { old, diff, loss } : null;
};
const shopPatch = (s: Shop) => ({ venueId: s.venueId, toName: s.name, fromName: s.supplierName });
const isNarrow = () => window.innerWidth < 768;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** Shu mahsulot yozilgan boshqa (oldingi) qator indeksi; takror bo'lmasa -1. */
const duplicateOf = (rows: Row[], i: number) => {
  const r = rows[i];
  if (!r.name.trim()) return -1;
  // Ikkalasi ham ro'yxatdan tanlangan bo'lsa id bo'yicha: nomi bir xil ikki xil mahsulot bo'lishi mumkin
  return rows.findIndex((o, k) => k < i && (r.productId && o.productId ? r.productId === o.productId : same(r.name, o.name)));
};
const rowError = (rows: Row[], i: number): string | null => {
  const r = rows[i];
  if (isEmpty(r)) return null;
  if (!r.name.trim()) return tr("nomini yozing");
  const dup = duplicateOf(rows, i);
  if (dup >= 0) return tr("\"{0}\" {1}-qatorda bor, miqdorini o'sha yerda oshiring", r.name.trim(), dup + 1);
  if (!(toNumber(r.quantity) > 0)) return tr("sonini yozing");
  if (isCountUnit(r.unit) && !Number.isInteger(toNumber(r.quantity))) return tr("\"{0}\" butun son bo'lishi kerak", trv(r.unit));
  if (!r.unitPrice || !(toNumber(r.unitPrice) >= 0)) return tr("narxini yozing");
  return null;
};

const cellInput = "w-full h-full min-h-7 bg-transparent px-1.5 text-[13px] text-foreground outline-none focus:bg-primary/10";

/** Izlash uchun: katta-kichik harf, tutuq belgisi va tinish belgilari farq qilmaydi. */
const norm = (v: string) => v.toLowerCase().replace(/[\u2018\u2019\u02BB\u02BC`'"«».,+()-]/g, "").trim();
/** Hamma so'zi uchraydigan qatorlar; nomi shu yozuv bilan boshlanganlari oldinda. */
function search<T extends { label: string; hint?: string; find?: string }>(options: T[], value: string): T[] {
  const q = norm(value), words = q.split(/\s+/);
  const rank = (o: T) => { const l = norm(o.label); return l === q ? 0 : l.startsWith(q) ? 1 : 2; };
  return options.filter(o => { const text = norm(`${o.label} ${o.hint ?? ""} ${o.find ?? ""}`); return words.every(x => text.includes(x)); })
    .sort((a, b) => rank(a) - rank(b));
}

/** Yozish ham, ro'yxatdan tanlash ham mumkin bo'lgan maydon. */
export function Combo<T extends { key: string; label: string; hint?: string; /** ko'rinmaydi, faqat izlashda */ find?: string }>({ value, options, onChange, onPick, label, className = "", autoFocus, placeholder, notFound, strict }: {
  value: string; options: T[]; onChange: (v: string) => void; onPick: (o: T) => void;
  label: string; className?: string; autoFocus?: boolean; placeholder?: string;
  /** Berilsa — izlash maydoni: birinchi topilgani belgilanadi (Enter tanlaydi), topilmasa shu yozuv chiqadi. */
  notFound?: string;
  /** Faqat ro'yxatdagisi yaraydi: maydondan chiqilganda yagona topilgani o'zi tanlanadi. */
  strict?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searching = typed && !!norm(value);
  const shown = (searching ? search(options, value) : options).slice(0, 50);
  const visible = open && (shown.length > 0 || (!!notFound && searching));

  useEffect(() => { listRef.current?.children[active]?.scrollIntoView({ block: "nearest" }); }, [active]);

  const show = () => { setOpen(true); setTyped(false); setActive(-1); };
  // Ro'yxat blur ichida darhol o'chirilsa, Dialog fokusni o'ziga tortib oladi va
  // bosilgan katak fokus olmay qoladi. Shuning uchun fokus ko'chib bo'lgach yopiladi.
  const closeOnLeave = () => setTimeout(() => {
    if (!rootRef.current?.contains(document.activeElement)) {
      setOpen(false);
      if (strict && searching && shown.length === 1) onPick(shown[0]);
    }
  }, 0);
  const pick = (o: T) => { onPick(o); setOpen(false); };

  return (
    <div className={`relative h-full ${className}`} ref={rootRef} onBlur={closeOnLeave}>
      <input
        role="combobox" aria-label={label} aria-expanded={visible} autoComplete="off" autoFocus={autoFocus}
        data-combo-open={visible || undefined}
        className={`${cellInput} pr-6`} value={value}
        placeholder={placeholder}
        onFocus={e => { show(); if (notFound) e.currentTarget.select(); }} onClick={() => setOpen(true)}
        onChange={e => { onChange(e.target.value); setTyped(true); setOpen(true); setActive(notFound && e.target.value.trim() ? 0 : -1); }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, shown.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); if (visible && shown[active]) pick(shown[active]); else setOpen(false); }
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      {visible && (
        <div ref={listRef} role="listbox" className="absolute left-0 top-full z-20 max-h-52 w-full min-w-24 overflow-y-auto rounded-md border border-input bg-white py-1 text-left font-sans shadow-lg">
          {!shown.length && <div className="px-2 py-1.5 text-xs text-muted-foreground">{notFound}</div>}
          {shown.map((o, i) => (
            <button key={o.key} type="button" role="option" aria-selected={i === active} tabIndex={-1}
              onMouseDown={e => e.preventDefault()} onClick={() => pick(o)}
              className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-xs text-foreground hover:bg-accent ${i === active ? "bg-accent" : ""}`}>
              <span>{o.label}</span>
              {o.hint && <span className="shrink-0 text-muted-foreground">{o.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ruDate = (iso: string) => iso.split("-").reverse().join(".");

/** Saqlangan yuk xatini A4 qog'ozga chop etadi. */
export function printWaybill(order: SupplierOrder) {
  const w = order.waybill;
  if (!w) return;
  const rows = Array.from({ length: Math.max(MIN_ROWS, order.items.length) }, (_, i) => {
    const it = order.items[i];
    return `<tr><td class="c">${i + 1}</td><td>${esc(it?.productName)}</td><td class="c">${esc(it?.unit)}</td>
      <td class="r">${it ? esc(fmtNum(it.quantity, 7)) : ""}</td><td class="r">${it ? esc(fmtNum(it.unitPrice)) : ""}</td><td class="r">${it ? esc(fmtNum(it.total)) : ""}</td></tr>`;
  }).join("");
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${tr("Yuk xati")} ${esc(w.number)}</title><style>
    @page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:12pt "Times New Roman",serif;color:#000;margin:0}
    .d{text-align:right;margin-bottom:4mm}h1{font-size:16pt;text-align:center;margin:0 0 5mm}
    .l{display:flex;gap:2mm;margin-bottom:3mm}.l b{font-weight:400;white-space:nowrap}.l span{flex:1;border-bottom:1px solid #000;padding-left:2mm;min-height:6mm}
    table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #000;padding:1mm 1.5mm;height:8mm;font-size:11pt;overflow-wrap:anywhere}
    th{font-weight:400;font-size:10pt;line-height:1.15}tr{break-inside:avoid}thead{display:table-header-group}.t td{font-weight:700}.c{text-align:center}.r{text-align:right}
    .s{display:flex;gap:12mm;margin-top:10mm}.s .l{flex:1}
  </style></head><body><div class="d">${esc(ruDate(w.docDate))} г.</div><h1>YUK XATI/НАКЛАДНАЯ № ${esc(w.number)}</h1>
  <div class="l"><b>Kimdan/От кого</b><span>${esc(w.fromName)}</span></div><div class="l"><b>Kimga/Кому</b><span>${esc(w.toName)}</span></div>
  <table><colgroup><col style="width:5%"><col style="width:36%"><col style="width:11%"><col style="width:14%"><col style="width:16%"><col style="width:18%"></colgroup>
  <thead><tr><th>№</th><th>${tr("Nomi")}<br>Наименование</th><th>${tr("Uch.bir")}<br>Ед.изм.</th><th>${tr("Soni")}<br>Кол-во</th><th>${tr("Narxi")}<br>Цена</th><th>${tr("Summasi")}<br>Сумма</th></tr></thead><tbody>${rows}<tr class="t"><td class="r" colspan="5">Jami/Итого</td><td class="r">${esc(fmtNum(order.totalAmount))}</td></tr></tbody></table>
  <div class="s"><div class="l"><b>Berdim/Отпустил</b><span>${esc(w.releasedBy)}</span></div><div class="l"><b>Oldim/Получил</b><span>${esc(w.receivedBy)}</span></div></div>
  </body></html>`;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return;
    win.onafterprint = () => setTimeout(() => frame.remove(), 0);
    win.focus();
    win.print();
  };
  document.body.appendChild(frame);
}

/**
 * Yuk xati oynasi. `order` berilsa — saqlangan hujjatni ko'rsatadi,
 * berilmasa — yangi hujjat to'ldiriladi (u bilan birga buyurtma yaratiladi).
 * `shops` berilsa — ta'minotchi kabineti: hujjat tanlangan korxonaga yuboriladi.
 */
export function WaybillDialog({ open, onClose, order, suppliers = [], products: shopProducts = [], shops, releasedBy = "", onCreated }: {
  open: boolean; onClose: () => void; order: SupplierOrder | null;
  suppliers?: Supplier[]; products?: Product[]; shops?: Shop[]; releasedBy?: string; onCreated: (o: SupplierOrder) => void;
}) {
  const { toast } = useToast();
  const [doc, setDoc] = useState<Doc>(emptyDoc);
  const [rows, setRows] = useState<Row[]>(emptyRows);
  const [autoNumber, setAutoNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const readOnly = !!order;
  const portal = !!shops;
  const [goods, setGoods] = useState<Goods[]>([]);
  // Tanlangan do'konning mahsulotlari va ta'minotchi avval yuborgan tovarlar; id — goods ichidagi tartib raqami
  const products = useMemo(() => (portal
    ? goods.map((g, i): Product => ({ id: i + 1, name: g.name, unit: g.unit ?? "", packUnit: g.packUnit, packSize: g.packSize, barcode: g.barcode, price: 0 }))
    : shopProducts), [portal, goods, shopProducts]);
  useEffect(() => {
    if (!open || order || !portal) return;
    let stale = false;
    apiFetch<Goods[]>(`/api/supplier/goods${doc.venueId ? `?venueId=${doc.venueId}` : ""}`)
      .then(g => {
        if (stale) return;
        setGoods(g);
        // Do'kon almashsa ro'yxat ham boshqa: yozilgan qatorlar nomi bo'yicha qayta bog'lanadi
        setRows(rs => rs.map(r => {
          const found = g.flatMap((x, i) => (r.name.trim() && same(x.name, r.name) ? [i + 1] : []));
          return { ...r, productId: found.length === 1 ? found[0] : null };
        }));
      })
      .catch((err: Error) => { if (!stale) toast({ title: tr("Mahsulotlar ro'yxati yuklanmadi"), description: err.message, variant: "destructive" }); });
    return () => { stale = true; };
  }, [open, order, portal, doc.venueId]);

  useEffect(() => {
    if (!open || order) return;
    setRows(emptyRows());
    setDoc(emptyDoc());
    if (shops) {
      setDoc({ ...emptyDoc(), ...(shops.length === 1 ? shopPatch(shops[0]) : {}), releasedBy });
      return;
    }
    let stale = false;
    apiFetch<{ number: string; toName: string; receivedBy: string }>("/api/retail/waybills/defaults")
      .then(d => {
        if (stale) return;
        setAutoNumber(d.number);
        // Foydalanuvchi yozib ulgurgan maydonlar saqlanadi
        setDoc(prev => ({ ...prev, number: prev.number || d.number, toName: prev.toName || d.toName, receivedBy: prev.receivedBy || d.receivedBy }));
      })
      .catch((err: Error) => { if (!stale) toast({ title: tr("Yuk xati ma'lumotlari yuklanmadi"), description: err.message, variant: "destructive" }); });
    return () => { stale = true; };
  }, [open, order]);

  const set = (patch: Partial<Doc>) => setDoc(d => ({ ...d, ...patch }));
  const setRow = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const pickProduct = (i: number, p: Product) => {
    if (!portal) return pickShopProduct(i, p);
    const last = goods[p.id - 1]?.sent[0];
    setRow(i, {
      productId: p.id, name: p.name, unit: last?.unit || (hasPack(p) && p.packUnit) || p.unit || "dona", unitPrice: last ? String(last.unitPrice) : "", barcode: p.barcode ?? "",
    });
  };
  const pickShopProduct = (i: number, p: Product) => setRows(rs => rs.map((r, k) => (k === i
    ? { ...r, productId: p.id, name: p.name, unit: hasPack(p) ? p.packUnit! : p.unit, unitPrice: costFor(p, hasPack(p) ? p.packUnit! : p.unit), quantity: r.quantity || "1" } : r)));
  // Yozilgan narx yo'qolmaydi: yangi birlikka mos qayta hisoblanadi (dona → blok: × qadoq hajmi)
  const changeUnit = (i: number, p: Product, unit: string) => {
    const price = toNumber(rows[i].unitPrice);
    const unitPrice = rows[i].unitPrice && price >= 0
      ? String(Number((price / unitSize(p, rows[i].unit) * unitSize(p, unit)).toFixed(2)))
      : costFor(p, unit);
    setRow(i, { unit, unitPrice });
  };
  /** Narxni boshqa birlikka o'tkazadi (blok ↔ dona); birliklar bog'liqligi noma'lum bo'lsa null. */
  const sentPrice = (s: { unit: string | null; unitPrice: number }, unit: string, p?: Product) => {
    if (s.unit === unit) return s.unitPrice;
    if (!p || ![s.unit, unit].every(u => u === p.unit || (hasPack(p) && u === p.packUnit))) return null;
    return Number((s.unitPrice / unitSize(p, s.unit!) * unitSize(p, unit)).toFixed(2));
  };
  // Ta'minotchi: narxi avvalgi yuk xatidagi shu birlikdan, bo'lmasa qadoq hajmi bo'yicha olinadi
  const pickPortalUnit = (i: number, unit: string, p?: Product) => {
    const r = rows[i], price = toNumber(r.unitPrice);
    if (!p || unit === r.unit) return setRow(i, { unit });
    const before = goods[p.id - 1]?.sent.find(s => s.unit === unit);
    const converted = price > 0 ? sentPrice({ unit: r.unit, unitPrice: price }, unit, p) : null;
    setRow(i, { unit, unitPrice: String(before?.unitPrice ?? converted ?? "") });
  };
  /** Narx boshqa birlikniki bo'lsa (dona yozilib, blok narxi qo'yilgan) — o'sha birlik, aks holda null. */
  const mixedUnit = (r: Row, p?: Product) => {
    const price = toNumber(r.unitPrice), k = p?.packSize ?? 1;
    if (!p || !hasPack(p) || !(k > 1) || !(price > 0) || ![p.unit, p.packUnit].includes(r.unit)) return null;
    // Solishtiriladigan narx: do'konda oxirgi tan narx, ta'minotchida o'zining avvalgi yuk xati
    const sent = portal ? goods[p.id - 1]?.sent.map(s => sentPrice(s, r.unit, p)).find(v => v) : lastCost(p) * unitSize(p, r.unit);
    if (!sent) return null;
    const far = Math.max(2, k / 2);
    if (r.unit === p.unit) return price / sent >= far ? p.packUnit! : null;
    return sent / price >= far ? p.unit : null;
  };
  const usedElsewhere = (i: number, id: number) => rows.some((r, k) => k !== i && r.productId === id);
  const typeName = (i: number, name: string) => {
    const matches = name.trim() ? products.filter(p => same(p.name, name) && !usedElsewhere(i, p.id)) : [];
    if (matches.length === 1) pickProduct(i, matches[0]);
    // Tanlangan mahsulot nomi o'zgartirilsa, uning birligi va narxi yangi nomga o'tib qolmasin
    else setRow(i, {
      name, productId: null, ...(rows[i].productId ? { unit: "", unitPrice: "", barcode: "" } : {}),
      ...(portal && name.trim() && (rows[i].productId || !rows[i].unit) ? { unit: "dona" } : {}),
    });
  };
  const typeSupplier = (fromName: string) => {
    const matches = fromName.trim() ? suppliers.filter(s => same(s.name, fromName) || same(s.companyName ?? "", fromName)) : [];
    set({ fromName, supplierId: matches.length === 1 ? matches[0].id : null });
  };

  const typeShop = (toName: string) => {
    const matches = toName.trim() ? shops!.filter(s => same(s.name, toName)) : [];
    set(matches.length === 1 ? { ...shopPatch(matches[0]), toName } : { toName, venueId: null, fromName: "" });
  };

  const filled = rows.filter(r => !isEmpty(r));
  const total = readOnly ? order.totalAmount : filled.reduce((s, r) => s + (toNumber(r.quantity) * toNumber(r.unitPrice) || 0), 0);
  const unlisted = rows.filter((r, i) => r.name.trim() && !r.productId && duplicateOf(rows, i) < 0).length;
  const errorOf = (i: number) => rowError(rows, i) ?? (!portal || isEmpty(rows[i]) ? null
    : !rows[i].unit.trim() ? tr("birligini yozing") : !(toNumber(rows[i].unitPrice) > 0) ? tr("narxini yozing") : null);
  const badRow = rows.findIndex((_, i) => errorOf(i));
  const problem =
    portal && !doc.venueId ? (doc.toName.trim() ? tr("\"{0}\" sizga ochilmagan: \"Kimga\" ro'yxatidan korxonani tanlang", doc.toName.trim()) : tr("\"Kimga\" maydonida korxonani tanlang")) :
    !doc.fromName.trim() ? tr("\"Kimdan\" maydonini to'ldiring") :
    !doc.toName.trim() ? tr("\"Kimga\" maydonini to'ldiring") :
    !doc.docDate ? tr("Sanani tanlang") :
    badRow >= 0 ? tr("{0}-qator: {1}", badRow + 1, errorOf(badRow)) :
    filled.length === 0 ? tr("Kamida bitta mahsulot kiriting") : null;
  const dirty = !readOnly && (filled.length > 0 || (!portal && !!doc.fromName.trim()));

  const requestClose = () => {
    if (saving) return;
    if (dirty && !confirm(portal ? tr("Yuk xati yuborilmagan. Baribir yopilsinmi?") : tr("Yuk xati saqlanmagan. Baribir yopilsinmi?"))) return;
    onClose();
  };

  const save = async () => {
    if (problem || saving) return;
    const mixed = filled.flatMap(r => {
      const other = mixedUnit(r, products.find(p => p.id === r.productId));
      return other ? [tr("{0}: {1} {2} × {3} — bu 1 {4} narxiga o'xshaydi", r.name.trim(), r.quantity, trv(r.unit), fmtNum(toNumber(r.unitPrice)), other)] : [];
    });
    if (mixed.length && !confirm(tr("Birligini tekshiring:\n{0}\nHammasi to'g'rimi, baribir {1}?", mixed.join("\n"), portal ? tr("yuborilsinmi") : tr("saqlansinmi")))) return;
    setSaving(true);
    try {
      const created = await apiFetch<SupplierOrder>(portal ? `/api/supplier/venues/${doc.venueId}/waybills` : "/api/retail/waybills", {
        method: "POST",
        body: JSON.stringify(portal ? {
          docDate: doc.docDate, releasedBy: doc.releasedBy.trim() || null,
          items: filled.map((r, i) => ({
            name: r.name.trim(), unit: r.unit.trim(), quantity: toNumber(r.quantity), unitPrice: toNumber(r.unitPrice),
            barcode: (filled.findIndex(o => o.barcode === r.barcode) === i && r.barcode) || null,
          })),
        } : {
          // Raqam o'zgartirilmagan bo'lsa serverning o'zi navbatdagisini beradi
          number: doc.number.trim() && doc.number !== autoNumber ? doc.number.trim() : null,
          docDate: doc.docDate, supplierId: doc.supplierId, fromName: doc.fromName, toName: doc.toName,
          releasedBy: doc.releasedBy || null, receivedBy: doc.receivedBy || null,
          items: filled.map(r => ({
            productId: r.productId, name: r.name, unit: r.unit || null,
            quantity: toNumber(r.quantity), unitPrice: toNumber(r.unitPrice),
          })),
        }),
      });
      toast(portal
        ? { title: tr("Yuk xati № {0} yuborildi", created.waybill?.number), description: tr("Do'kon qabul qilsa, shu yerda ko'rinadi") }
        : { title: tr("Yuk xati № {0} saqlandi", created.waybill?.number) });
      onCreated(created);
    } catch (err: any) {
      toast({ title: tr("Xato"), description: typeof err.message === "string" ? err.message : tr("Ma'lumotlarni tekshiring"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const w = order?.waybill;
  const productOptions = products.map(p => ({
    key: String(p.id), label: p.name, product: p,
    ...(portal ? { find: p.barcode ?? undefined } : { hint: [trv(p.unit), p.barcode].filter(Boolean).join(" · ") }),
  }));
  const supplierOptions = suppliers.map(s => ({ key: String(s.id), label: s.name, hint: [s.companyName, s.phone].filter(Boolean).join(" · ") || undefined, supplier: s }));
  const shopOptions = (shops ?? []).map(s => ({ key: String(s.venueId), label: s.name, hint: [s.address, s.phone].filter(Boolean).join(" · ") || undefined, shop: s }));
  /** Hujjatga birlik o'zbekcha yoziladi, boshqa tilda yonida tarjimasi ko'rinadi */
  const unitHint = (u: string) => (trv(u) === u ? undefined : trv(u));
  const unitOptions = UNITS.map(u => ({ key: u, label: u, hint: unitHint(u) }));
  /** Ta'minotchi hujjatidagi birliklar: avval mahsulotning o'ziniki va avvalgi yuk xatlaridagisi. */
  const unitsFor = (p?: Product) => {
    const own = p ? [p.unit, hasPack(p) ? p.packUnit! : "", ...(goods[p.id - 1]?.sent ?? []).map(s => s.unit ?? "")] : [];
    return [...new Set([...own, ...UNITS])].filter(Boolean).map(u => ({
      key: u, label: u, hint: p && hasPack(p) && u === p.packUnit ? `${fmtNum(p.packSize ?? 1, 3)} ${trv(p.unit)}` : unitHint(u),
    }));
  };
  const line = "min-w-0 flex-1 border-b border-foreground";
  const cell = "border border-foreground p-0 h-8";
  const viewRows = readOnly ? Array.from({ length: Math.max(MIN_ROWS, order.items.length) }, (_, i) => order.items[i]) : [];

  return (
    <Dialog open={open} onOpenChange={o => { if (!o) requestClose(); }}>
      <DialogContent
        className="flex max-h-[96dvh] w-[calc(100vw-1rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0"
        onInteractOutside={e => e.preventDefault()}
        // Telefonda fokus varaqni yon tomonga surib yuboradi
        onOpenAutoFocus={e => { if (isNarrow()) e.preventDefault(); }}
        onEscapeKeyDown={e => { if (document.activeElement?.hasAttribute("data-combo-open")) e.preventDefault(); }}
      >
        <div className="border-b border-border bg-card px-4 py-3 pr-12">
          <DialogTitle className="text-base">{readOnly ? tr("Yuk xati") : portal ? tr("Yangi yuk xati") : tr("Yangi buyurtma — yuk xati")}</DialogTitle>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-muted p-2 sm:p-5">
          <div className="mx-auto min-w-[640px] max-w-[760px] bg-white px-6 py-7 font-serif text-[15px] text-foreground shadow-md sm:px-10">
            <div className="flex justify-end">
              {w ? <span>{ruDate(w.docDate)} г.</span> : (
                <label className="flex items-center gap-1">
                  <input type="date" aria-label={tr("Sana")} value={doc.docDate} onChange={e => set({ docDate: e.target.value })} className="border-b border-foreground bg-transparent px-1 outline-none focus:bg-primary/10" /> г.
                </label>
              )}
            </div>
            <div className="my-3 flex items-end justify-center gap-1 text-xl font-bold">
              <span>YUK XATI/НАКЛАДНАЯ №</span>
              {w ? <span className="min-w-16 border-b border-foreground px-2 text-center">{w.number}</span> : portal ? (
                <span className="border-b border-foreground px-2 font-sans text-xs font-normal leading-6 text-muted-foreground">{tr("yuborilganda beriladi")}</span>
              ) : (
                <input aria-label={tr("Yuk xati raqami")} maxLength={40} value={doc.number} onChange={e => set({ number: e.target.value })} className="w-28 border-b border-foreground bg-transparent px-1 text-center outline-none focus:bg-primary/10" />
              )}
            </div>
            <div className="mb-2 flex items-end gap-2">
              <span className="shrink-0">Kimdan/От кого</span>
              <div className={line}>
                {w ? <span className="px-1.5">{w.fromName}</span> : portal ? <span className="block min-h-7 px-1.5 leading-7">{doc.fromName || releasedBy}</span> : (
                  <Combo label={tr("Kimdan")} autoFocus={!isNarrow()} value={doc.fromName} options={supplierOptions} placeholder={tr("Nomi, firmasi yoki telefonini yozing")} notFound={tr("Ro'yxatda yo'q: yozilganicha saqlanadi")} onChange={typeSupplier}
                    onPick={o => set({ fromName: o.label, supplierId: o.supplier.id })} />
                )}
              </div>
            </div>
            <div className="mb-3 flex items-end gap-2">
              <span className="shrink-0">Kimga/Кому</span>
              <div className={line}>
                {w ? <span className="px-1.5">{w.toName}</span> : portal ? (
                  <Combo label={tr("Kimga")} autoFocus={!isNarrow() && !doc.venueId} value={doc.toName} options={shopOptions} strict placeholder={tr("Do'kon nomini yozing yoki tanlang")} notFound={tr("Bunday do'kon topilmadi")} onChange={typeShop} onPick={o => set(shopPatch(o.shop))} />
                ) : (
                  <input aria-label={tr("Kimga")} maxLength={300} className={cellInput} value={doc.toName} onChange={e => set({ toName: e.target.value })} />
                )}
              </div>
            </div>

            <table className="w-full table-fixed border-collapse">
              <colgroup><col className="w-[5%]" /><col className="w-[36%]" /><col className="w-[13%]" /><col className="w-[13%]" /><col className="w-[15%]" /><col className="w-[18%]" /></colgroup>
              <thead className="text-[13px] leading-tight">
                <tr>
                  {[["№"], [tr("Nomi"), "Наименование"], [tr("Uch.bir"), "Ед.изм."], [tr("Soni"), "Кол-во"], [tr("Narxi"), "Цена"], [tr("Summasi"), "Сумма"]].map(h => (
                    <th key={h[0]} className="border border-foreground px-1 py-0.5 font-normal">{h[0]}{h[1] && <><br />{h[1]}</>}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {readOnly ? viewRows.map((it, i) => (
                  <tr key={i}>
                    <td className={`${cell} text-center`}>{i + 1}</td>
                    <td className={`${cell} px-1.5 break-words`}>{it?.productName}</td>
                    <td className={`${cell} text-center`}>{trv(it?.unit)}</td>
                    <td className={`${cell} px-1.5 text-right`}>{it && fmtNum(it.quantity, 7)}</td>
                    <td className={`${cell} px-1.5 text-right`}>{it && fmtNum(it.unitPrice)}</td>
                    <td className={`${cell} px-1.5 text-right`}>{it && fmtNum(it.total)}</td>
                  </tr>
                )) : rows.map((r, i) => {
                  const product = r.productId ? products.find(p => p.id === r.productId) : undefined;
                  const change = portal ? null : priceChange(r, product);
                  const other = mixedUnit(r, product);
                  const sum = toNumber(r.quantity) * toNumber(r.unitPrice);
                  return (
                    <tr key={i}>
                      <td className={`${cell} text-center`}>{i + 1}</td>
                      <td className={`${cell} ${duplicateOf(rows, i) >= 0 ? "bg-red-100" : ""}`}>
                        <Combo label={tr("{0}-qator nomi", i + 1)} value={r.name} options={productOptions.filter(o => !usedElsewhere(i, o.product.id))} onChange={v => typeName(i, v)} onPick={o => pickProduct(i, o.product)} />
                      </td>
                      <td className={cell}>
                        {portal ? (
                          <Combo label={tr("{0}-qator birligi", i + 1)} value={r.unit} options={unitsFor(product)} onChange={v => setRow(i, { unit: v })} onPick={o => pickPortalUnit(i, o.key, product)} />
                        ) : product ? (hasPack(product) ? (
                          <select aria-label={tr("{0}-qator birligi", i + 1)} value={r.unit} className={cellInput}
                            onChange={e => changeUnit(i, product, e.target.value)}>
                            <option value={product.unit}>{trv(product.unit)}</option>
                            <option value={product.packUnit!}>{trv(product.packUnit)} ({product.packSize} {trv(product.unit)})</option>
                          </select>
                        ) : <div className="px-1.5 text-center">{trv(r.unit)}</div>) : (
                          <Combo label={tr("{0}-qator birligi", i + 1)} value={r.unit} options={unitOptions} onChange={v => setRow(i, { unit: v })} onPick={o => setRow(i, { unit: o.label })} />
                        )}
                      </td>
                      <td className={cell}><input inputMode="decimal" aria-label={tr("{0}-qator soni", i + 1)} onFocus={e => e.currentTarget.select()} className={`${cellInput} text-right`} value={r.quantity} onChange={e => setRow(i, { quantity: e.target.value.replace(/[^\d.,]/g, "") })} /></td>
                      <td className={cell}>
                        <input inputMode="decimal" aria-label={tr("{0}-qator narxi", i + 1)} style={change || other ? { height: "auto" } : undefined} onFocus={e => e.currentTarget.select()} className={`${cellInput} text-right`} value={r.unitPrice} onChange={e => setRow(i, { unitPrice: e.target.value.replace(/[^\d.,]/g, "") })} />
                        {other && <div className="px-1.5 pb-0.5 text-right font-sans text-[10px] font-semibold leading-tight text-red-700">{tr("1 {0} narxi emasmi?", other)}</div>}
                        {change && (
                          <div className={`px-1.5 pb-0.5 text-right font-sans text-[10px] leading-tight ${change.diff > 0 || change.loss ? "text-red-700" : "text-green-700"}`}>
                            {change.diff !== 0 && <div>{tr("oldin {0} ({1}{2})", fmtNum(change.old), change.diff > 0 ? "+" : "−", fmtNum(Math.abs(change.diff)))}</div>}
                            {change.loss && <div>{tr("sotuv narxi: {0}", fmtNum((product?.price ?? 0) * unitSize(product!, r.unit)))}</div>}
                          </div>
                        )}
                      </td>
                      <td className={`${cell} px-1.5 text-right`}>{r.quantity && r.unitPrice && Number.isFinite(sum) ? fmtNum(sum) : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="text-[13px] font-bold">
                <tr>
                  <td colSpan={5} className={`${cell} px-1.5 text-right`}>Jami/Итого</td>
                  <td aria-label={tr("Jami summa")} className={`${cell} px-1.5 text-right`}>{fmtNum(total)}</td>
                </tr>
              </tfoot>
            </table>
            {!readOnly && rows.length < 200 && (
              <Button type="button" size="sm" variant="ghost" className="mt-1 font-sans" onClick={() => setRows(rs => [...rs, emptyRow()])}>
                <Plus className="mr-1 h-3.5 w-3.5" />{" "}{tr("Qator qo'shish")}
              </Button>
            )}

            <div className="mt-6 grid grid-cols-2 gap-8">
              {([["Berdim/Отпустил", "releasedBy"], ["Oldim/Получил", "receivedBy"]] as const).map(([label, key]) => (
                <div key={key} className="flex items-end gap-2">
                  <span className="shrink-0">{label}</span>
                  <div className={line}>
                    {w ? <span className="px-1.5">{w[key]}</span> : portal && key === "receivedBy" ? <span className="block min-h-7 px-1.5 font-sans text-xs leading-7 text-muted-foreground">{tr("do'kon qabul qilganda")}</span> : (
                      <input aria-label={label} maxLength={200} className={cellInput} value={doc[key]} onChange={e => set({ [key]: e.target.value })} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-4 py-3">
          <div className="min-w-0 text-sm">
            <div className="font-bold">{tr("Jami: {0} so'm", fmtNum(total))}</div>
            {!readOnly && dirty && problem && <div className="text-xs text-muted-foreground">{problem}</div>}
            {!readOnly && !portal && unlisted > 0 && <div className="text-xs text-amber-500">{tr("{0} ta nom mahsulotlar ro'yxatida yo'q: hujjatda bo'ladi, qoldiqqa qo'shilmaydi", unlisted)}</div>}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={requestClose} disabled={saving}>{readOnly ? tr("Yopish") : tr("Bekor qilish")}</Button>
            {order ? (
              <Button onClick={() => printWaybill(order)}><Printer className="mr-1 h-4 w-4" />{" "}{tr("Chop etish")}</Button>
            ) : (
              <Button onClick={save} disabled={saving || !!problem}>{portal ? <Send className="mr-1 h-4 w-4" /> : <Save className="mr-1 h-4 w-4" />} {portal ? (saving ? tr("Yuborilmoqda...") : tr("Do'konga yuborish")) : saving ? tr("Saqlanmoqda...") : tr("Saqlash")}</Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

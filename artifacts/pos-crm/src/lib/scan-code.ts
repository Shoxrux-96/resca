// GS1 kodlari (DataMatrix, QR, GS1 Digital Link) ichidagi ma'lumotlar
export type Gs1 = {
  gtin: string;
  lot?: string;
  serial?: string;
  productionDate?: string;
  expiryDate?: string;
};

const FIXED: Record<string, number> = { "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2 };
const VARIABLE = ["10", "21", "22", "30", "37", "91", "92", "93"];

// YYMMDD; kun 00 bo'lsa GS1 qoidasiga ko'ra oyning oxirgi kuni
function gs1Date(v: string): string | undefined {
  if (!/^\d{6}$/.test(v)) return undefined;
  const y = 2000 + Number(v.slice(0, 2)), m = Number(v.slice(2, 4));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const d = Number(v.slice(4)) || last;
  if (m < 1 || m > 12 || d > last) return undefined;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function fields(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (s.startsWith("(")) {
    for (const m of s.matchAll(/\((\d{2,4})\)([^(]*)/g)) out[m[1]] = m[2].replace(/\x1d/g, "");
    return out;
  }
  let i = 0;
  while (i < s.length) {
    if (s[i] === "\x1d") { i++; continue; }
    const ai = s.slice(i, i + 2);
    if (FIXED[ai]) {
      out[ai] = s.slice(i + 2, i + 2 + FIXED[ai]);
      i += 2 + FIXED[ai];
    } else if (VARIABLE.includes(ai)) {
      const end = s.indexOf("\x1d", i);
      out[ai] = s.slice(i + 2, end < 0 ? s.length : end);
      i = end < 0 ? s.length : end + 1;
    } else break; // notanish maydon: qolganini taxmin qilmaymiz
  }
  return out;
}

export function parseGs1(code: string): Gs1 | null {
  let s = code.replace(/^\](d2|C1|Q3)/, "").replace(/^[\x1d\s]+/, "").trim();
  const link = s.match(/^https?:\/\/[^?#]*?\/01\/(\d{8,14})(\/[^?#]*)?(\?[^#]*)?/);
  if (link) {
    const path = [...(link[2] ?? "").matchAll(/\/(10|21)\/([^/]+)/g)];
    const query = [...(link[3] ?? "").matchAll(/[?&](10|11|15|17|21)=([^&]+)/g)];
    s = "(01)" + link[1].padStart(14, "0") + [...path, ...query].map(m => {
      let v = m[2];
      try { v = decodeURIComponent(v); } catch { /* buzilgan belgi: o'zicha qoladi */ }
      return `(${m[1]})${v}`;
    }).join("");
  }
  // Tasodifiy raqamlar GS1 deb o'qilmasin: 01 + 14 raqam, keyin tanish maydon
  if (!/^(\(01\)\d{14}(\(|$)|01\d{14}(10|11|15|17|21|\x1d|$))/.test(s)) return null;
  const f = fields(s);
  if (!/^\d{14}$/.test(f["01"] ?? "")) return null;
  return {
    gtin: f["01"],
    lot: f["10"] || undefined,
    serial: f["21"] || undefined,
    productionDate: gs1Date(f["11"] ?? ""),
    expiryDate: gs1Date(f["17"] ?? f["15"] ?? ""),
  };
}

export function gtinFromScan(code: string): string | null {
  const parsed = parseGs1(code);
  if (parsed) return parsed.gtin;
  // Tamaki qutisidagi 29 belgili markirovka: GTIN + seriya, AI'larsiz
  const s = code.replace(/^\](d2|C1|Q3)/, "").replace(/^[\x1d\s]+/, "");
  const m = s.length === 29 ? s.match(/^(0\d{13})/) : null;
  return m ? m[1] : null;
}

export function findByScan<T extends { barcode?: string | null }>(products: T[], code: string): T | undefined {
  const exact = products.find(p => p.barcode === code.trim());
  if (exact) return exact;
  const gtin = gtinFromScan(code);
  if (!gtin) return undefined;
  return products.find(p => !!p.barcode && /^\d{8,14}$/.test(p.barcode) && p.barcode.padStart(14, "0") === gtin);
}

/** Saqlanadigan kod: markirovka (DataMatrix, GS1 QR) ichidan qadoqdagi EAN-13/EAN-8 olinadi. Yaroqsiz bo'lsa "". */
export function barcodeToSave(scanned: string): string {
  const gtin = gtinFromScan(scanned);
  if (gtin) return gtin.replace(/^0{6}(?=\d{8}$)/, "").replace(/^0(?=\d{13}$)/, "");
  const code = scanned.trim();
  return /^[\x21-\x7e]{1,48}$/.test(code) ? code : "";
}

/**
 * Pul va miqdorlarni aniq ko'rsatish: 999 milliard va undan katta summa ham, 7 xonali kasr ham.
 * JS sonida 15-16 ta raqam sig'adi, shuning uchun hisob BigInt'da, o'nlik matn ustida bajariladi.
 */
import { tr } from "@/lib/i18n";

export type Amount = number | string;
const DIGITS = 7;

/** "123.45" → 12345n va 2 ta kasr xonasi. */
function parse(value: Amount): { n: bigint; scale: number } {
  const m = /^(-?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(value ?? 0).trim());
  if (!m) return { n: 0n, scale: 0 };
  const frac = m[3] ?? "";
  let n = BigInt((m[2] || "0") + frac);
  let scale = frac.length - Number(m[4] ?? 0);
  if (scale < 0) { n *= 10n ** BigInt(-scale); scale = 0; }
  return { n: m[1] ? -n : n, scale };
}

function toText(n: bigint, scale: number) {
  const digits = (n < 0n ? -n : n).toString().padStart(scale + 1, "0");
  const cut = digits.length - scale;
  const frac = digits.slice(cut).replace(/0+$/, "");
  return `${n < 0n ? "-" : ""}${digits.slice(0, cut)}${frac && `.${frac}`}`;
}

/** Ko'paytmalar yig'indisi: exactSum(products.map(p => [p.stock, p.price])). */
export function exactSum(rows: (Amount | Amount[])[]): string {
  let total = 0n;
  let scale = 0;
  for (const row of rows) {
    let n = 1n;
    let s = 0;
    for (const v of Array.isArray(row) ? row : [row]) { const p = parse(v); n *= p.n; s += p.scale; }
    if (s > scale) { total *= 10n ** BigInt(s - scale); scale = s; }
    total += n * 10n ** BigInt(scale - s);
  }
  return toText(total, scale);
}

/** Bo'linma, kasr qismi 7 xonagacha. */
export function exactDivide(a: Amount, b: number): string {
  const x = parse(a), y = parse(b);
  if (!y.n) return "0";
  const top = x.n * 10n ** BigInt(DIGITS + 1 + y.scale), bottom = y.n * 10n ** BigInt(x.scale);
  return toText(top / bottom, DIGITS + 1);
}

/** 1234567.5 → "1 234 567,5". Kasr 7 xonagacha, oxiridagi nollarsiz. */
export function formatNumber(value: Amount): string {
  let { n, scale } = parse(value);
  if (scale > DIGITS) {
    const unit = 10n ** BigInt(scale - DIGITS);
    n = (n + (n < 0n ? -unit : unit) / 2n) / unit;
    scale = DIGITS;
  }
  const [int, frac] = toText(n, scale).split(".");
  return int.replace(/\B(?=(\d{3})+$)/g, "\u00a0") + (frac ? `,${frac}` : "");
}

export const formatMoney = (value: Amount) => tr("{0} so'm", formatNumber(value));

/** Grafik o'qi uchun qisqa yozuv: 1 200 000 → "1.2 mln". Kartalarda ishlatilmaydi. */
const short = (n: number) => String(Number(n.toFixed(2)));
export function compact(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return tr("{0} mlrd", short(n / 1e9));
  if (a >= 1e6) return tr("{0} mln", short(n / 1e6));
  if (a >= 1e4) return tr("{0} ming", short(n / 1e3));
  return short(n);
}

/** Tiyingacha yaxlitlash: serverdagi qator summasi bilan bir xil. */
export const roundTiyin = (n: number) => Math.round(Number((n * 100).toFixed(4))) / 100;

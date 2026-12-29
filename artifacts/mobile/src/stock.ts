import { formatNumber } from "./money.ts";
import { trv } from "./i18n";

/** Qoldiq shu songa yetsa yoki undan kamaysa "Kam" hisoblanadi. Serverdagi LOW_STOCK_LIMIT (ai_data.py) bilan bir xil bo'lsin. */
export const LOW_STOCK_LIMIT = 10;

/** Faqat butun sonda bo'ladigan birliklar. Serverdagi COUNT_UNITS (batches.py) bilan bir xil bo'lsin. */
const COUNT_UNITS = ["dona", "quti", "blok", "pachka", "paket", "qop", "dasta", "o'ram", "komplekt"];
export const isCountUnit = (unit?: string | null) => COUNT_UNITS.includes((unit ?? "").trim().toLowerCase());

type Packed = { stock: number | null; unit?: string | null; packUnit?: string | null; packSize?: number | null; isScale?: boolean | null };
/** Qoldiqni butun qadoq va ortib qolgan birliklarga ajratadi: 134 dona → 22 blok va 2 dona. Qadoqsiz bo'lsa null. */
export function splitPacks(p: Packed) {
  const size = p.packSize ?? 1;
  if (p.stock == null || p.isScale || !p.packUnit || !(size > 1)) return null;
  const packs = Math.floor(Number((p.stock / size).toFixed(7)));
  return { packs, loose: Number((p.stock - packs * size).toFixed(7)) };
}
/** "22 blok 2 dona"; qadoqsiz mahsulotda "7,1993 kg". */
export function stockText(p: Packed) {
  const unit = trv(p.unit || "dona"), split = splitPacks(p);
  if (!split) return `${formatNumber(p.stock ?? 0)} ${unit}`;
  return [split.packs && `${formatNumber(split.packs)} ${trv(p.packUnit)}`, (split.loose || !split.packs) && `${formatNumber(split.loose)} ${unit}`].filter(Boolean).join(" ");
}

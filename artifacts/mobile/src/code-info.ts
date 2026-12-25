// Koddan aniqlab bo'ladigan ma'lumotlar. Haqiqiylik (asl yoki soxta) koddan aniqlanmaydi.
import { gtinFromScan, parseGs1 } from "./scan-code.ts";

// GS1 prefiksi: kod qaysi davlatdagi GS1 a'zosiga berilgan (mahsulot boshqa joyda ishlab chiqarilgan bo'lishi mumkin)
const PREFIXES: [number, number, string][] = [
  [1, 19, "AQSh/Kanada"], [30, 39, "AQSh/Kanada"], [60, 139, "AQSh/Kanada"], [300, 379, "Fransiya"], [380, 380, "Bolgariya"],
  [383, 383, "Sloveniya"], [385, 385, "Xorvatiya"], [400, 440, "Germaniya"], [450, 459, "Yaponiya"], [460, 469, "Rossiya"],
  [470, 470, "Qirg'iziston"], [471, 471, "Tayvan"], [474, 474, "Estoniya"], [475, 475, "Latviya"], [476, 476, "Ozarbayjon"],
  [477, 477, "Litva"], [478, 478, "O'zbekiston"], [480, 480, "Filippin"], [481, 481, "Belarus"], [482, 482, "Ukraina"],
  [483, 483, "Turkmaniston"], [484, 484, "Moldova"], [485, 485, "Armaniston"], [486, 486, "Gruziya"], [487, 487, "Qozog'iston"],
  [488, 488, "Tojikiston"], [489, 489, "Gonkong"], [490, 499, "Yaponiya"], [500, 509, "Buyuk Britaniya"], [520, 521, "Gretsiya"],
  [540, 549, "Belgiya/Lyuksemburg"], [560, 560, "Portugaliya"], [570, 579, "Daniya"], [590, 590, "Polsha"], [594, 594, "Ruminiya"],
  [599, 599, "Vengriya"], [622, 622, "Misr"], [626, 626, "Eron"], [628, 628, "Saudiya Arabistoni"], [629, 629, "BAA"],
  [640, 649, "Finlandiya"], [690, 699, "Xitoy"], [700, 709, "Norvegiya"], [729, 729, "Isroil"], [730, 739, "Shvetsiya"],
  [750, 750, "Meksika"], [754, 755, "Kanada"], [760, 769, "Shveytsariya"], [779, 779, "Argentina"], [789, 790, "Braziliya"],
  [800, 839, "Italiya"], [840, 849, "Ispaniya"], [858, 858, "Slovakiya"], [859, 859, "Chexiya"], [860, 860, "Serbiya"],
  [868, 869, "Turkiya"], [870, 879, "Niderlandiya"], [880, 880, "Janubiy Koreya"], [885, 885, "Tailand"], [888, 888, "Singapur"],
  [890, 890, "Hindiston"], [893, 893, "Vyetnam"], [899, 899, "Indoneziya"], [900, 919, "Avstriya"], [930, 939, "Avstraliya"],
  [940, 949, "Yangi Zelandiya"], [955, 955, "Malayziya"],
];

export function checkDigitOk(digits: string): boolean {
  const sum = [...digits.slice(0, -1)].reverse().reduce((s, d, i) => s + Number(d) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

export function codeInfo(code: string) {
  const gs1 = parseGs1(code);
  const raw = code.trim();
  const gtin = gtinFromScan(code) ?? (/^(\d{8}|\d{12,14})$/.test(raw) ? raw.padStart(14, "0") : null);
  if (!gtin) return { gtin: null, valid: false, inStore: false, country: undefined, gs1: null };
  // EAN-8 da prefiks boshidan, qolganlarida GTIN-13 ning birinchi uch raqami
  const prefix = Number(gtin.startsWith("000000") ? gtin.slice(6, 9) : gtin.slice(1, 4));
  const inStore = (prefix >= 20 && prefix <= 29) || (prefix >= 200 && prefix <= 299);
  const valid = checkDigitOk(gtin);
  const country = valid && !inStore ? PREFIXES.find(([a, b]) => prefix >= a && prefix <= b)?.[2] : undefined;
  return { gtin, valid, inStore, country, gs1 };
}

// Ochiq (ko'ngilli to'ldiriladigan) baza: asosan oziq-ovqat, to'liq emas
export async function lookupProduct(gtin: string): Promise<{ name?: string; brand?: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const code = gtin.replace(/^0{6}(?=\d{8}$)/, "").replace(/^0(?=\d{13}$)/, "");
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands`, { signal: controller.signal });
    const data = await res.json();
    if (data?.status !== 1) return null;
    return { name: data.product?.product_name || undefined, brand: data.product?.brands || undefined };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

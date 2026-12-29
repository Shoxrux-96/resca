// Koddan aniqlab bo'ladigan ma'lumotlar. Haqiqiylik (asl yoki soxta) koddan aniqlanmaydi.
import { gtinFromScan, parseGs1 } from "./scan-code.ts";
import { tr } from "./i18n.ts";

// GS1 prefiksi: kod qaysi davlatdagi GS1 a'zosiga berilgan (mahsulot boshqa joyda ishlab chiqarilgan bo'lishi mumkin)
const PREFIXES: [number, number, string][] = [
  [1, 19, tr("AQSh/Kanada")], [30, 39, tr("AQSh/Kanada")], [60, 139, tr("AQSh/Kanada")], [300, 379, tr("Fransiya")], [380, 380, tr("Bolgariya")],
  [383, 383, tr("Sloveniya")], [385, 385, tr("Xorvatiya")], [400, 440, tr("Germaniya")], [450, 459, tr("Yaponiya")], [460, 469, tr("Rossiya")],
  [470, 470, tr("Qirg'iziston")], [471, 471, tr("Tayvan")], [474, 474, tr("Estoniya")], [475, 475, tr("Latviya")], [476, 476, tr("Ozarbayjon")],
  [477, 477, tr("Litva")], [478, 478, tr("O'zbekiston")], [480, 480, tr("Filippin")], [481, 481, tr("Belarus")], [482, 482, tr("Ukraina")],
  [483, 483, tr("Turkmaniston")], [484, 484, tr("Moldova")], [485, 485, tr("Armaniston")], [486, 486, tr("Gruziya")], [487, 487, tr("Qozog'iston")],
  [488, 488, tr("Tojikiston")], [489, 489, tr("Gonkong")], [490, 499, tr("Yaponiya")], [500, 509, tr("Buyuk Britaniya")], [520, 521, tr("Gretsiya")],
  [540, 549, tr("Belgiya/Lyuksemburg")], [560, 560, tr("Portugaliya")], [570, 579, tr("Daniya")], [590, 590, tr("Polsha")], [594, 594, tr("Ruminiya")],
  [599, 599, tr("Vengriya")], [622, 622, tr("Misr")], [626, 626, tr("Eron")], [628, 628, tr("Saudiya Arabistoni")], [629, 629, tr("BAA")],
  [640, 649, tr("Finlandiya")], [690, 699, tr("Xitoy")], [700, 709, tr("Norvegiya")], [729, 729, tr("Isroil")], [730, 739, tr("Shvetsiya")],
  [750, 750, tr("Meksika")], [754, 755, tr("Kanada")], [760, 769, tr("Shveytsariya")], [779, 779, tr("Argentina")], [789, 790, tr("Braziliya")],
  [800, 839, tr("Italiya")], [840, 849, tr("Ispaniya")], [858, 858, tr("Slovakiya")], [859, 859, tr("Chexiya")], [860, 860, tr("Serbiya")],
  [868, 869, tr("Turkiya")], [870, 879, tr("Niderlandiya")], [880, 880, tr("Janubiy Koreya")], [885, 885, tr("Tailand")], [888, 888, tr("Singapur")],
  [890, 890, tr("Hindiston")], [893, 893, tr("Vyetnam")], [899, 899, tr("Indoneziya")], [900, 919, tr("Avstriya")], [930, 939, tr("Avstraliya")],
  [940, 949, tr("Yangi Zelandiya")], [955, 955, tr("Malayziya")],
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

// Ilova tili. O'zbekcha matnning o'zi kalit: tr("Jami: {0}", summa). Tarjimalar lib/i18n/translations.tsv faylida,
// yangi matn qo'shilganda `node lib/i18n/build.mjs` ishlatiladi. Saytdagi src/lib/i18n.ts bilan bir xil qoidalar
import { reloadAppAsync } from "expo";
import * as SecureStore from "expo-secure-store";
import { DevSettings } from "react-native";

import en from "./i18n/en.json";
import ru from "./i18n/ru.json";
import known from "./i18n/values.json";

export const LANGS = [["uz-new", "Özbekça"], ["uz", "O'zbekcha"], ["ru", "Русский"], ["en", "English"]] as const;
export type Lang = (typeof LANGS)[number][0];
type Arg = string | number | boolean | null | undefined;

const KEY = "resca.lang";
const isLang = (v: unknown): v is Lang => LANGS.some(l => l[0] === v);
const stored = (() => { try { return SecureStore.getItem(KEY); } catch { return null; } })();

export const lang: Lang = isLang(stored) ? stored : "uz-new";
export const isUz = lang === "uz" || lang === "uz-new";
/** Odam tilni o'zi tanlaganmi */
export const langChosen = isLang(stored);

const words: Record<string, string> = lang === "ru" ? ru : lang === "en" ? en : {};
const values = new Set<string>(known);

// Yangi alifbo: o' → ö, g' → ğ, sh → ş, ch → ç. Nomlar va inglizcha so'zlar o'z holicha qoladi
const KEEP = /https?:\/\/\S+|<[^>]*>|\{[^}]*\}|\b(?:Chrome|Machine|[Bb]atch|[Pp]ush|Cash|cash|Dashboard|Chat ID|chat ID|BotFather|HTTPS?)\b/g;
const PAIRS: Record<string, string> = { o: "ö", O: "Ö", g: "ğ", G: "Ğ", s: "ş", S: "Ş", c: "ç", C: "Ç" };
const latin = (s: string) => s
  .replace(/([sS])['‘’ʻʼ`]([hH])/g, "$1\u0000$2")
  .replace(/([oOgG])['‘’ʻʼ`]/g, (_, l) => PAIRS[l])
  .replace(/([sScC])[hH]/g, (_, l) => PAIRS[l])
  .split("\u0000").join("");
function toNewLatin(s: string) {
  let out = "", at = 0;
  for (const m of s.matchAll(KEEP)) { out += latin(s.slice(at, m.index)) + m[0]; at = m.index + m[0].length; }
  return out + latin(s.slice(at));
}

/** Songa mos shakl: ruscha 1 товар, 2 товара, 5 товаров; inglizcha 1 item, 2 items. */
function plural(value: Arg, forms: string[]) {
  const text = String(value ?? "").replace(/[\s\u00a0\u202f−-]/g, ""), n = Number(/^\d+/.exec(text)?.[0] ?? 0);
  if (/[.,]\d/.test(text)) return forms[1];
  if (forms.length === 2) return forms[n === 1 ? 0 : 1];
  const ten = n % 10, hundred = n % 100;
  return forms[ten === 1 && hundred !== 11 ? 0 : ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? 1 : 2];
}
const ready = new Map<string, string>();
function template(s: string) {
  if (lang === "uz") return s;
  let t = ready.get(s);
  if (t === undefined) ready.set(s, (t = lang === "uz-new" ? toNewLatin(s) : (words[s] ?? s)));
  return t;
}
/** Matnni tanlangan tilda beradi, {0}, {1} o'rniga qiymatlar qo'yiladi. */
export function tr(s: string, ...args: Arg[]): string {
  return template(s).replace(/\{(\d+)(?:\|([^}]*))?\}/g, (_, i, forms?: string) => {
    const v = args[Number(i)];
    return forms !== undefined ? plural(v, forms.split("|")) : v == null || typeof v === "boolean" ? "" : String(v);
  });
}
/** Bazadan kelgan tayyor qiymat (birlik, toifa). Odam o'zi yozgan boshqa nomlar o'zgarmaydi. */
export const trv = (s: string | null | undefined): string => (!s ? "" : values.has(s) ? template(s) : s);

/** Matnlar ekranlar ochilishida bir marta o'qiladi, shuning uchun til almashgach ilova o'zini qayta ochadi. */
export async function setLanguage(next: Lang) {
  SecureStore.setItem(KEY, next);
  // Expo Go da reloadAppAsync hech narsa qilmaydi
  if (__DEV__) DevSettings.reload();
  else await reloadAppAsync("Til almashdi");
}
/** Kirilganda hodimning oldin tanlagan tili: telefonda hali til tanlanmagan bo'lsagina qo'yiladi. */
export function adoptLanguage(saved: string | null | undefined): boolean {
  if (langChosen || !isLang(saved) || saved === lang) return false;
  setLanguage(saved).catch(() => {});
  return true;
}

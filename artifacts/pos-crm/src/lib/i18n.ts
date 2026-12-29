// Tizim tili. O'zbekcha matnning o'zi kalit: tr("Jami: {0}", summa). Tarjimalar lib/i18n/translations.tsv faylida,
// asl matnlar eski alifboda yoziladi, sayt esa boshida yangi alifboda ochiladi. Yangi matn qo'shilganda `node lib/i18n/build.mjs` ishlatiladi
export const LANGS = [["uz-new", "Özbekça", "Öz"], ["uz", "O'zbekcha (eski alifbo)", "O'z"], ["ru", "Русский", "Рус"], ["en", "English", "Eng"]] as const;
export type Lang = (typeof LANGS)[number][0];
type Arg = string | number | boolean | null | undefined;

const KEY = "resca_lang";
const isLang = (v: unknown): v is Lang => LANGS.some(l => l[0] === v);
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const store = (v: Lang) => { try { localStorage.setItem(KEY, v); } catch { /* maxfiy oynada xotira yopiq bo'lishi mumkin */ } };

/** Telegram ichida ochilganda mijoz ilovasining tili. */
function telegramLang(): string | null {
  try {
    const data = new URLSearchParams(location.hash.slice(1)).get("tgWebAppData");
    const code = JSON.parse(new URLSearchParams(data ?? "").get("user") ?? "null")?.language_code ?? null;
    return code === "uz" ? "uz-new" : code;
  } catch {
    return null;
  }
}
function detect(): Lang {
  const asked = new URLSearchParams(location.search).get("lang");
  // Botdagi tugma tilni havolada beradi
  if (isLang(asked)) { store(asked); return asked; }
  const old = stored(), tg = telegramLang();
  return isLang(old) ? old : isLang(tg) ? tg : "uz-new";
}

export const lang: Lang = detect();
export const isUz = lang === "uz" || lang === "uz-new";
/** Oy nomi kabi yozuvlar uchun brauzer tili */
export const LOCALE = { uz: "uz-UZ", "uz-new": "uz-UZ", ru: "ru-RU", en: "en-GB" }[lang];
/** Odam tilni o'zi tanlaganmi */
export const langChosen = () => isLang(stored());

let words: Record<string, string> = {};
let values = new Set<string>();
/** Sahifalardan oldin chaqiriladi: ularning ayrim matnlari fayl ochilishi bilanoq o'qiladi. */
export async function loadLanguage() {
  document.documentElement.lang = lang === "uz-new" ? "uz" : lang;
  if (lang === "uz") return;
  values = new Set((await import("@/i18n/values.json")).default);
  if (lang === "ru") words = (await import("@/i18n/ru.json")).default;
  if (lang === "en") words = (await import("@/i18n/en.json")).default;
}

// Yangi alifbo: o' → ö, g' → ğ, sh → ş, ch → ç. Nomlar va inglizcha so'zlar o'z holicha qoladi
const KEEP = /https?:\/\/\S+|<[^>]*>|\{[^}]*\}|\b(?:Chrome|Machine|[Bb]atch|[Pp]ush|Cash|cash|Dashboard|Chat ID|chat ID|BotFather|HTTPS?|Dilshod Rahimov)\b/g;
const PAIRS: Record<string, string> = { o: "ö", O: "Ö", g: "ğ", G: "Ğ", s: "ş", S: "Ş", c: "ç", C: "Ç" };
const latin = (s: string) => s
  .replace(/([sS])['‘’ʻʼ`]([hH])/g, "$1\u0000$2")
  .replace(/([oOgG])['‘’ʻʼ`]/g, (_, l) => PAIRS[l])
  .replace(/([sScC])[hH]/g, (_, l) => PAIRS[l])
  .replace(/\u0000/g, "");
export function toNewLatin(s: string) {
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
  if (t === undefined) ready.set(s, t = lang === "uz-new" ? toNewLatin(s) : words[s] ?? s);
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

/** Viloyat, tuman va mahalla nomi. */
export const place = (s: string | null | undefined): string => (lang === "uz-new" ? toNewLatin(s ?? "") : trv(s));

/** Tanlangan til eslab qolinadi va sahifa qayta ochiladi. Kirgan hodimniki serverda ham saqlanadi: xabarlar shu tilda boradi. */
export async function setLanguage(next: Lang, token?: string | null) {
  store(next);
  if (token) await saveLanguage(next, token);
  const url = new URL(location.href);
  if (url.searchParams.has("lang")) { url.searchParams.set("lang", next); history.replaceState(null, "", url); }
  location.reload();
}
const saveLanguage = (language: Lang, token: string) =>
  fetch("/api/auth/language", { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ language }) }).catch(() => {});

/** Kirilganda: qurilmada til tanlangan bo'lsa shu, bo'lmasa hodimning oldingi tili qo'yiladi. */
export function languageOnLogin(saved: string | null | undefined, token: string) {
  if (langChosen()) { if (saved !== lang) saveLanguage(lang, token); }
  else if (isLang(saved) && saved !== lang) { store(saved); location.reload(); }
}

import { categoryEmoji } from "@/components/product-photo";
import { isUz, tr, trv } from "@/lib/i18n";

/** Kafe mahsulotlari ikki turga bo'linadi: sotiladigani menyuda (products), masalliq faqat omborda (inventory_items) turadi. */
export type InvItem = {
  id: number; venueId: number; name: string; category: string; itemType: string; imageUrl?: string | null;
  unit: string; packUnit: string | null; packSize: number; quantity: number; minQuantity: number; costPrice: number; sellPrice: number; createdAt: string;
  barcode?: string | null; expiryDate?: string | null; isScale?: boolean; manufacturer?: string | null; country?: string | null; productionDate?: string | null; lotNumber?: string | null;
};

// Ilovadagi cafe-catalog.ts bilan bir xil bo'lsin
const COOKED = {
  "Taomlar": "Блюда", "Milliy taomlar": "Национальные блюда", "Sho'rvalar": "Супы", "Kaboblar": "Шашлыки", "Salatlar": "Салаты", "Baliq taomlari": "Рыбные блюда", "Garnirlar": "Гарниры", "Pishiriqlar": "Выпечка",
  "Nonushta": "Завтраки", "Lavashlar": "Лаваши", "Gamburgerlar": "Бургеры", "Pizzalar": "Пицца", "Sushilar": "Суши", "Fastfood": "Фастфуд", "Desertlar": "Десерты", "Issiq ichimliklar": "Горячие напитки",
};
const GOODS = {
  "Ichimliklar": "Напитки", "Gazli ichimliklar": "Газированные напитки", "Sharbatlar": "Соки", "Suv": "Вода", "Energetik ichimliklar": "Энергетики", "Pivolar": "Пиво", "Spirtli ichimliklar": "Алкоголь",
  "Sut mahsulotlari": "Молочные продукты", "Nonlar": "Хлеб", "Mevalar": "Фрукты", "Shirinliklar": "Сладости", "Muzqaymoqlar": "Мороженое", "Gazaklar": "Снеки", "Tamaki mahsulotlari": "Табак", "Boshqa": "Другое",
};
type Category = { value: string; label: string; ru: string; color: string; /** Oshxonada pishiriladi (retsept) yoki tayyor holda olib sotiladi */ cooked?: boolean };
const COLORS: Record<string, string> = {
  "Taomlar": "bg-orange-500/10 text-orange-400 border-orange-500/40", "Sho'rvalar": "bg-yellow-500/10 text-yellow-400 border-yellow-500/40", "Kaboblar": "bg-red-600/10 text-red-500 border-red-500/40",
  "Salatlar": "bg-green-500/10 text-green-400 border-green-500/40", "Lavashlar": "bg-amber-600/10 text-amber-500 border-amber-500/40", "Gamburgerlar": "bg-red-500/10 text-red-400 border-red-500/40",
  "Pizzalar": "bg-red-500/10 text-red-400 border-red-500/40", "Sushilar": "bg-indigo-500/10 text-indigo-400 border-indigo-500/40", "Fastfood": "bg-orange-500/10 text-orange-400 border-orange-500/40",
  "Ichimliklar": "bg-blue-500/10 text-blue-400 border-blue-500/40",
};
const OTHER = "bg-zinc-500/10 text-muted-foreground border-border";
const list = (names: Record<string, string>, cooked: boolean): Category[] => Object.entries(names).map(([value, ru]) => ({ value, label: `${categoryEmoji(value, true)} ${trv(value)}`, ru, color: COLORS[value] ?? OTHER, cooked }));
export const DISH_CATEGORIES = [...list(COOKED, true), ...list(GOODS, false)];
export const RAW_CATEGORIES = [
  { value: "go'sht", label: tr("🥩 Go'sht"), ru: "Мясо" },
  { value: "sabzavot", label: tr("🥕 Sabzavot"), ru: "Овощи" },
  { value: "meva", label: tr("🍎 Meva"), ru: "Фрукты" },
  { value: "ichimlik", label: tr("🥤 Ichimlik"), ru: "Напитки" },
  { value: "spirtli", label: tr("🍷 Spirtli ichimlik"), ru: "Алкоголь" },
  { value: "sut-mahsulot", label: tr("🥛 Sut mahsulot"), ru: "Молочные" },
  { value: "un-mahsulot", label: tr("🌾 Un mahsulot"), ru: "Мучные" },
  { value: "don", label: tr("🌾 Don (guruch, tariq)"), ru: "Крупы" },
  { value: "ziravor", label: tr("🧂 Ziravor"), ru: "Специи" },
  { value: "yog'", label: tr("🫒 Yog'"), ru: "Масло" },
  { value: "shirinlik", label: tr("🍰 Shirinlik"), ru: "Сладости" },
  { value: "muzqaymoq", label: tr("🍦 Muzqaymoq"), ru: "Мороженое" },
  { value: "non", label: tr("🍞 Non"), ru: "Хлеб" },
  { value: "sous", label: tr("🫙 Sous"), ru: "Соусы" },
  { value: "konserva", label: tr("🥫 Konserva"), ru: "Консервы" },
  { value: "boshqa", label: tr("📦 Boshqa"), ru: "Другое" },
];

export const dishCategory = (value: string): Category => DISH_CATEGORIES.find(c => c.value === value) ?? { value, label: `${categoryEmoji(value, true)} ${trv(value)}`, ru: "", color: OTHER };
/** Ombordagi bo'lim nomi: masalliqniki o'z ro'yxatidan, tayyor mahsulotniki menyudan. */
export const stockCategory = (value: string) => RAW_CATEGORIES.find(c => c.value === value)?.label ?? dishCategory(value).label;
export const withRu = (c: { label: string; ru: string }) => (isUz && c.ru ? `${c.label} · ${c.ru}` : c.label);

/** Retsept bilan tayyorlanadigan taom birliklari. */
export const DISH_UNITS = ["1 PORSIYA", "1.5 PORSIYA", "dona", "LITR", "BAKAL", "CHOYNAK", "IDISH (TOVOQ)"];
/** Ombor birliklari, do'kondagi ro'yxat bilan bir xil. */
export const STOCK_UNITS = ["dona", "pachka", "blok", "kg", "gr", "litr", "metr", "quti", "paket", "dasta", "sm", "ml", "o'ram", "komplekt", "qop"];
export const SCALE_UNITS = ["kg", "gr", "litr", "ml"];
/** Bu birliklar tarozisiz tanlanmaydi. */
export const byWeight = (unit: string) => ["kg", "gr"].includes(unit.toLowerCase());

// Kafe mahsulotlari ro'yxatlari, saytdagi lib/cafe-catalog.ts bilan bir xil bo'lsin (React'siz)
import { tr, trv } from "./i18n.ts";

/** Ombordagi yozuv: masalliq (ingredient) yoki menyudagi tayyor mahsulotning qoldig'i (direct). */
export type InvItem = {
  id: number; name: string; category: string; itemType: string; imageUrl?: string | null; unit: string; packUnit: string | null; packSize: number;
  quantity: number; minQuantity: number; costPrice: number; sellPrice: number; barcode?: string | null; expiryDate?: string | null; isScale?: boolean;
  manufacturer?: string | null; country?: string | null; productionDate?: string | null; lotNumber?: string | null;
};

/** Oshxonada pishiriladi: retsepti bo'yicha masalliqlar ayiriladi */
export const COOKED = ["Taomlar", "Milliy taomlar", "Sho'rvalar", "Kaboblar", "Salatlar", "Baliq taomlari", "Garnirlar", "Pishiriqlar", "Nonushta", "Lavashlar", "Gamburgerlar", "Pizzalar", "Sushilar", "Fastfood", "Desertlar", "Issiq ichimliklar"];
/** Tayyor holda olib sotiladi: o'zi sanaladi */
export const GOODS = ["Ichimliklar", "Gazli ichimliklar", "Sharbatlar", "Suv", "Energetik ichimliklar", "Pivolar", "Spirtli ichimliklar", "Sut mahsulotlari", "Nonlar", "Mevalar", "Shirinliklar", "Muzqaymoqlar", "Gazaklar", "Tamaki mahsulotlari", "Boshqa"];
export const DISH_CATEGORIES = [...COOKED, ...GOODS];
const RAW: Record<string, string> = {
  "go'sht": tr("🥩 Go'sht"), "sabzavot": tr("🥕 Sabzavot"), "meva": tr("🍎 Meva"), "ichimlik": tr("🥤 Ichimlik"), "spirtli": tr("🍷 Spirtli ichimlik"), "sut-mahsulot": tr("🥛 Sut mahsulot"),
  "un-mahsulot": tr("🌾 Un mahsulot"), "don": tr("🌾 Don (guruch, tariq)"), "ziravor": tr("🧂 Ziravor"), "yog'": tr("🫒 Yog'"), "shirinlik": tr("🍰 Shirinlik"), "muzqaymoq": tr("🍦 Muzqaymoq"),
  "non": tr("🍞 Non"), "sous": tr("🫙 Sous"), "konserva": tr("🥫 Konserva"), "boshqa": tr("📦 Boshqa"),
};
export const RAW_CATEGORIES = Object.keys(RAW);
export const categoryName = (value: string) => RAW[value] ?? trv(value);

export const DISH_UNITS = ["1 PORSIYA", "1.5 PORSIYA", "dona", "LITR", "BAKAL", "CHOYNAK", "IDISH (TOVOQ)"];
export const STOCK_UNITS = ["dona", "pachka", "blok", "kg", "gr", "litr", "metr", "quti", "paket", "dasta", "sm", "ml", "o'ram", "komplekt", "qop"];
export const SCALE_UNITS = ["kg", "gr", "litr", "ml"];
/** Bu birliklar tarozisiz tanlanmaydi. */
export const byWeight = (unit: string) => ["kg", "gr"].includes(unit.toLowerCase());

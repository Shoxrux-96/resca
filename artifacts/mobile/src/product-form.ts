// Yangi mahsulot formasi: tekshirish va serverga yuboriladigan ma'lumot (React'siz, alohida sinaladi)
import { gtinFromScan } from "./scan-code.ts";
import { tr, trv } from "./i18n.ts";

// Saytdagi ro'yxat bilan bir xil
export const CATEGORIES = [
  "Meva va sabzavotlar",
  "Sut va sut mahsulotlari",
  "Go'sht va go'sht mahsulotlari",
  "Baliq va dengiz mahsulotlari",
  "Non va non mahsulotlari",
  "Don va yorma mahsulotlari",
  "Yog', sous va ziravorlar",
  "Shirinliklar va qandolat mahsulotlari",
  "Gazaklar (Snacks)",
  "Ichimliklar",
  "Spirtli ichimliklar",
  "Konserva va yarim tayyor mahsulotlar",
  "Muzlatilgan mahsulotlar",
  "Choy va qahva",
  "Kiyim-kechak",
  "Oyoq kiyimlar",
  "Sumka va aksessuarlar",
  "Maishiy texnika",
  "Elektronika va gadjetlar",
  "Uy-ro'zg'or buyumlari",
  "Tozalash va yuvish vositalari",
  "Shaxsiy gigiyena vositalari",
  "Kosmetika va parfyumeriya",
  "Bolalar mahsulotlari",
  "Kantselyariya va ofis buyumlari",
  "O'yinchoqlar",
  "Xo'jalik va qurilish mollari",
  "Avtomobil mahsulotlari",
  "Sport va dam olish mahsulotlari",
  "Uy hayvonlari mahsulotlari",
  "Sovg'alar, suvenirlar va bezaklar",
];

// Saytdagi birliklar ro'yxati (qadoq turi ham shu ro'yxatdan)
export const UNITS = ["dona", "pachka", "blok", "kg", "gr", "litr", "metr", "quti", "paket", "dasta", "sm", "ml", "o'ram", "komplekt", "qop"];

export type ProductForm = {
  name: string; isScale: boolean; category: string; expiryDate: string;
  manufacturer: string; country: string; productionDate: string; lotNumber: string;
  costPrice: string; price: string; stock: string; unit: string;
  packUnit: string; packSize: string; packPrice: string; barcode: string; description: string;
};

export const emptyForm: ProductForm = {
  name: "", isScale: false, category: "", expiryDate: "",
  manufacturer: "", country: "", productionDate: "", lotNumber: "",
  costPrice: "", price: "", stock: "", unit: "dona",
  packUnit: "", packSize: "1", packPrice: "", barcode: "", description: "",
};

// Markirovka kodidan qadoqdagi chiziqli kod (EAN-13 yoki EAN-8) saqlanadi
export function barcodeToSave(scanned: string): string {
  const gtin = gtinFromScan(scanned);
  if (gtin) return gtin.replace(/^0{6}(?=\d{8}$)/, "").replace(/^0(?=\d{13}$)/, "");
  const code = scanned.trim();
  return /^[\x21-\x7e]{1,48}$/.test(code) ? code : "";
}

export const num = (s: string) => {
  const t = s.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

// Yuboriladigan maydonlar saytdagi formaniki bilan bir xil: qadoq tanlansa "Miqdori" qadoqlar soni
export function buildProduct(f: ProductForm) {
  const price = num(f.price), costPrice = num(f.costPrice), stock = f.stock.trim() ? num(f.stock) : 0;
  const packSize = f.packUnit ? num(f.packSize) : 1;
  const packPrice = f.packUnit && f.packPrice.trim() ? num(f.packPrice) : null;
  if (!f.name.trim()) return { error: tr("Mahsulot nomini yozing") };
  if (!f.category) return { error: tr("Kategoriyani tanlang") };
  if (costPrice === null) return { error: tr("Tan narxni raqam bilan yozing") };
  if (!price) return { error: tr("Sotuv narxini raqam bilan yozing") };
  if (stock === null) return { error: tr("Miqdorini raqam bilan yozing") };
  if (!packSize) return { error: tr("1 {0} nechta {1} ekanini yozing", trv(f.packUnit), trv(f.unit)) };
  if (f.packUnit && f.packPrice.trim() && packPrice === null) return { error: tr("Qadoq narxini raqam bilan yozing") };
  return {
    product: {
      name: f.name.trim(), category: f.category, costPrice, price,
      stock: f.isScale ? stock : stock * packSize,
      unit: f.unit, packUnit: f.packUnit || null, packSize, packPrice,
      barcode: f.barcode.trim() || null, description: f.description.trim() || null,
      expiryDate: f.expiryDate || null, isScale: f.isScale,
      manufacturer: f.manufacturer.trim() || null, country: f.country.trim() || null,
      productionDate: f.productionDate || null, lotNumber: f.lotNumber.trim() || null,
    },
  };
}

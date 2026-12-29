import { useState } from "react";

// Rasmsiz mahsulot bo'sh ko'rinmasin: kategoriyasiga mos belgi va rang turadi (kafe va do'kon uchun umumiy).
// Mobil ilovadagi src/category-icon.ts bilan bir xil bo'lsin
const ICONS: [RegExp, string, number][] = [
  [/baliq taom/i, "🐟", 195], [/garnir/i, "🍚", 48], [/issiq ichimlik/i, "☕", 26], [/gazli/i, "🥤", 210], [/sharbat/i, "🧃", 30], [/^suv/i, "💧", 200], [/energetik/i, "⚡", 55], [/pivo/i, "🍺", 42],
  [/tamaki/i, "🚬", 20], [/^boshqa/i, "📦", 30],
  [/milliy|palov|^osh/i, "🍛", 32], [/sho'rva/i, "🍲", 24], [/kabob|shashlik|gril/i, "🍢", 12], [/salat/i, "🥗", 105], [/lavash|shaurma|doner/i, "🌯", 38],
  [/burger/i, "🍔", 28], [/pitsa|pizza/i, "🍕", 8], [/sushi/i, "🍣", 350], [/fast ?food/i, "🍟", 45], [/desert|\btort/i, "🍰", 335], [/muzqaymoq/i, "🍨", 200],
  [/nonushta/i, "🍳", 48], [/somsa|pishiriq/i, "🥟", 36], [/taom/i, "🍽️", 18],
  [/meva|sabzavot/i, "🍎", 95], [/sut/i, "🥛", 205], [/go'sht/i, "🥩", 355], [/baliq/i, "🐟", 195], [/^non|non va/i, "🍞", 34], [/don va|yorma/i, "🌾", 46],
  [/yog'|sous|ziravor/i, "🫒", 75], [/shirinlik|qandolat/i, "🍬", 325], [/gazak|snack/i, "🍿", 42], [/spirtli/i, "🍷", 340], [/ichimlik/i, "🥤", 210],
  [/konserva/i, "🥫", 10], [/muzlatilgan/i, "🧊", 190], [/choy|qahva/i, "🍵", 130], [/oyoq kiyim/i, "👟", 220], [/kiyim/i, "👕", 230], [/sumka/i, "👜", 25],
  [/texnika/i, "🔌", 215], [/elektronika/i, "📱", 235], [/uy-ro'zg'or/i, "🍽️", 180], [/tozalash|yuvish/i, "🧽", 52], [/gigiyena/i, "🧴", 185], [/kosmetika|parfyum/i, "💄", 330],
  [/bolalar/i, "🍼", 200], [/kantselyariya|ofis/i, "✏️", 40], [/o'yinchoq/i, "🧸", 30], [/qurilish/i, "🔨", 28], [/avtomobil/i, "🚗", 5], [/sport/i, "⚽", 140],
  [/hayvon/i, "🐾", 26], [/sovg'a|suvenir/i, "🎁", 345],
];
const find = (category: string) => ICONS.find(([rule]) => rule.test(category));
export const categoryEmoji = (category: string, cafe = false) => find(category)?.[1] ?? (cafe ? "🍽️" : "🛒");

/** Mahsulot rasmi; rasm yo'q yoki ochilmasa kategoriya belgisi. O'lchamni tashqi idish beradi. */
export function ProductPhoto({ url, category, cafe, alt = "", fit = "cover" }: { url: string | null | undefined; category: string; cafe?: boolean; alt?: string; fit?: "cover" | "contain" }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (url && broken !== url) return <img src={url} alt={alt} loading="lazy" onError={() => setBroken(url)} className={`h-full w-full ${fit === "cover" ? "object-cover" : "bg-white object-contain"}`} />;
  const hue = find(category)?.[2] ?? 0;
  return (
    <div aria-hidden style={{ containerType: "size", backgroundImage: `linear-gradient(135deg, hsl(${hue} 85% 60% / .12), hsl(${hue} 85% 50% / .32))` }} className="flex h-full w-full select-none items-center justify-center">
      <span className="text-[length:50cqmin] leading-none">{categoryEmoji(category, cafe)}</span>
    </div>
  );
}

// Rasmsiz mahsulot bo'sh ko'rinmasin: kategoriyasiga mos belgi va rang turadi (kafe va do'kon uchun umumiy).
// Saytdagi components/product-photo.tsx bilan bir xil bo'lsin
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
export function categoryIcon(category: string, cafe = false) {
  const [, emoji, hue] = ICONS.find(([rule]) => rule.test(category)) ?? [null, cafe ? "🍽️" : "🛒", 0];
  return { emoji, color: `hsl(${hue}, 85%, 90%)` };
}

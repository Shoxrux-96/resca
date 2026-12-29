import { LOW_STOCK_LIMIT, stockText } from "@/lib/stock";
import { Section } from "./panel-kit";
import { tr, trv } from "@/lib/i18n";

export type Product = {
  id: number; name: string; category: string; stock: number | null; unit: string;
  packUnit: string | null; packSize: number; isScale: boolean; expiryDate: string | null;
};

/** Muddatgacha necha kun qoldi; o'tib ketgan bo'lsa manfiy. */
function daysLeft(date: string | null) {
  if (!date) return null;
  const [y, m, d] = date.slice(0, 10).split("-").map(Number), now = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}
const dayText = (n: number) => (n < 0 ? tr("{0} kun oldin o'tgan", -n) : n === 0 ? tr("Bugun tugaydi") : tr("{0} kun qoldi", n));

/** E'tibor kerak bo'lgan mahsulotlar: kam qolgan, tugagan, muddati yaqin yoki o'tgan. */
export function stockAttention(products: Product[]) {
  const low = products.filter(p => (p.stock ?? 0) <= LOW_STOCK_LIMIT).sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0));
  const out = low.filter(p => (p.stock ?? 0) <= 0).length;
  // Tugagan mahsulotning muddati endi ahamiyatsiz
  const expiring = products
    .flatMap(p => { const left = daysLeft(p.expiryDate); return left !== null && left <= 7 && (p.stock ?? 0) > 0 ? [{ ...p, left }] : []; })
    .sort((a, b) => a.left - b.left);
  const expired = expiring.filter(p => p.left < 0).length;
  return { low, out, expiring, expired };
}

export function StockTables({ low, expiring, link }: ReturnType<typeof stockAttention> & { link: { href: string; label: string } }) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Section title={tr("Kam qolgan va tugagan ({0})", low.length)} link={link}
        empty={low.length ? null : tr("Hamma mahsulot yetarli")}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Mahsulot")}</th><th className="p-3 font-medium">{tr("Kategoriya")}</th><th className="p-3 text-right font-medium">{tr("Qoldiq")}</th></tr></thead>
        <tbody>
          {low.slice(0, 10).map(p => (
            <tr key={p.id} className="border-b last:border-0">
              <td className="max-w-52 truncate p-3 font-medium">{p.name}</td>
              <td className="max-w-40 truncate p-3 text-muted-foreground">{trv(p.category)}</td>
              <td className={`p-3 text-right font-bold ${(p.stock ?? 0) <= 0 ? "text-red-500" : "text-amber-500"}`}>{(p.stock ?? 0) <= 0 ? tr("Tugagan") : stockText(p)}</td>
            </tr>
          ))}
        </tbody>
      </Section>
      <Section title={tr("Muddati yaqin va o'tgan ({0})", expiring.length)} link={link}
        empty={expiring.length ? null : tr("Muddati yaqin mahsulot yo'q")}>
        <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Mahsulot")}</th><th className="p-3 text-right font-medium">{tr("Qoldiq")}</th><th className="p-3 text-right font-medium">{tr("Muddati")}</th></tr></thead>
        <tbody>
          {expiring.slice(0, 10).map(p => (
            <tr key={p.id} className="border-b last:border-0">
              <td className="max-w-52 truncate p-3 font-medium">{p.name}</td>
              <td className="p-3 text-right">{stockText(p)}</td>
              <td className={`p-3 text-right font-bold ${p.left < 0 ? "text-red-500" : "text-amber-500"}`}>{dayText(p.left)}</td>
            </tr>
          ))}
        </tbody>
      </Section>
    </div>
  );
}

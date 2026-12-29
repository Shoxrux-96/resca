import { useLive } from "@/lib/live";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api";
import { tr, trv } from "@/lib/i18n";

type Batch = {
  lotNumber: string; expiryDate: string | null; soldQuantity: number; revenue: number; profit: number | null;
  id: number; source: string; waybillNumber: string | null; supplierName: string | null;
  quantity: number; remaining: number; unitCost: number | null; createdAt: string;
};

const fmtNum = (n: number, digits = 2) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(n);
const sourceLabel = (b: Batch) =>
  b.source === "supplier" ? [b.waybillNumber ? tr("Yuk xati № {0}", b.waybillNumber) : tr("Buyurtma"), b.supplierName].filter(Boolean).join(" · ") :
  b.source === "opening" ? tr("Oldingi qoldiq") : b.source === "return" ? tr("Mijozdan qaytgan") : b.source === "receipt" ? tr("Telefondan kirim") : tr("Qo'lda kiritilgan");

/** Mahsulotning kelgan partiyalari: eskisi birinchi sotiladi, har biri o'z tan narxida. */
export function BatchesDialog({ product, onClose }: { product: { id: number; name: string; unit: string } | null; onClose: () => void }) {
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [error, setError] = useState("");

  const live = useLive();
  useEffect(() => { setBatches(null); }, [product]);

  useEffect(() => {
    if (!product) return;
    let stale = false;
    setError("");
    apiFetch<Batch[]>(`/api/retail/products/${product.id}/batches`)
      .then(b => { if (!stale) setBatches(b); })
      .catch((err: Error) => { if (!stale) setError(err.message); });
    return () => { stale = true; };
  }, [product, live]);

  const open = batches?.filter(b => b.remaining > 0) ?? [];
  // Foyda = shu partiyadan sotilgan tovar tushumi − uning tan narxi
  const totalRevenue = batches?.reduce((s, b) => s + b.revenue, 0) ?? 0;
  const totalProfit = batches?.some(b => b.profit == null) ? null : batches?.reduce((s, b) => s + (b.profit ?? 0), 0) ?? 0;
  const totalCost = open.reduce((s, b) => s + b.remaining * (b.unitCost ?? 0), 0);

  return (
    <Dialog open={!!product} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-1rem)] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tr("{0} — partiyalar", product?.name)}</DialogTitle>
          <DialogDescription>{tr("Avval eng eski partiya sotiladi. Foyda har bir partiyaning o'z tan narxi bilan hisoblanadi.")}</DialogDescription>
        </DialogHeader>
        {error ? <div className="py-6 text-center text-sm text-red-500">{error}</div> :
         !batches ? <div className="py-6 text-center text-sm text-muted-foreground">{tr("Yuklanmoqda...")}</div> :
         batches.length === 0 ? <div className="py-6 text-center text-sm text-muted-foreground">{tr("Partiya yo'q")}</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="p-2 text-left font-medium">{tr("Partiya")}</th>
                  <th className="p-2 text-left font-medium">{tr("Kelgan sana")}</th>
                  <th className="p-2 text-left font-medium">{tr("Qayerdan")}</th>
                  <th className="p-2 text-right font-medium">{tr("Kelgan")}</th>
                  <th className="p-2 text-right font-medium">{tr("Qolgan")}</th>
                  <th className="p-2 text-right font-medium">{tr("Tan narx")}</th>
                  <th className="p-2 text-right font-medium">{tr("Qoldiq summasi")}</th>
                  <th className="p-2 text-right font-medium">{tr("Sotilgan")}</th>
                  <th className="p-2 text-right font-medium">{tr("Tushum")}</th>
                  <th className="p-2 text-right font-medium">{tr("Foyda")}</th>
                </tr>
              </thead>
              <tbody>
                {batches.map(b => (
                  <tr key={b.id} className={`border-b ${b.remaining > 0 ? "" : "text-muted-foreground"}`}>
                    <td className="whitespace-nowrap p-2">
                      <div className="font-medium">{b.lotNumber}</div>
                      {b.expiryDate && <div className="text-xs text-muted-foreground">{tr("muddati {0}", new Date(b.expiryDate).toLocaleDateString("ru-RU"))}</div>}
                    </td>
                    <td className="whitespace-nowrap p-2">{new Date(b.createdAt).toLocaleDateString("ru-RU")}</td>
                    <td className="p-2">
                      {sourceLabel(b)}
                      {b.id === open[0]?.id && <Badge className="ml-2 bg-primary text-[10px]">{tr("Hozir sotilmoqda")}</Badge>}
                      {b.remaining <= 0 && <Badge variant="outline" className="ml-2 text-[10px]">{tr("Tugagan")}</Badge>}
                    </td>
                    <td className="whitespace-nowrap p-2 text-right">{fmtNum(b.quantity, 7)} {trv(product?.unit)}</td>
                    <td className="whitespace-nowrap p-2 text-right font-medium">{fmtNum(b.remaining, 7)} {trv(product?.unit)}</td>
                    <td className="whitespace-nowrap p-2 text-right">{b.unitCost == null ? tr("kiritilmagan") : fmtNum(b.unitCost)}</td>
                    <td className="whitespace-nowrap p-2 text-right">{b.unitCost == null ? "—" : fmtNum(b.remaining * b.unitCost)}</td>
                    <td className="whitespace-nowrap p-2 text-right">{fmtNum(b.soldQuantity, 7)} {trv(product?.unit)}</td>
                    <td className="whitespace-nowrap p-2 text-right">{fmtNum(b.revenue)}</td>
                    <td className={`whitespace-nowrap p-2 text-right font-semibold ${(b.profit ?? 0) < 0 ? "text-red-500" : "text-emerald-600"}`}>{b.profit == null ? "—" : fmtNum(b.profit)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-muted/30 font-bold">
                  <td className="p-2" colSpan={4}>{tr("Jami")}</td>
                  <td className="whitespace-nowrap p-2 text-right">{fmtNum(open.reduce((s, b) => s + b.remaining, 0), 7)} {trv(product?.unit)}</td>
                  <td />
                  <td className="whitespace-nowrap p-2 text-right">{tr("{0} so'm", fmtNum(totalCost))}</td>
                  <td />
                  <td className="whitespace-nowrap p-2 text-right">{fmtNum(totalRevenue)}</td>
                  <td className="whitespace-nowrap p-2 text-right">{totalProfit == null ? "—" : tr("{0} so'm", fmtNum(totalProfit))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{tr("Foydadan xarajatlar ayirilmagan. Partiya hisobi yoqilishidan oldingi sotuvlar bu jadvalda yo'q.")}</p>
      </DialogContent>
    </Dialog>
  );
}

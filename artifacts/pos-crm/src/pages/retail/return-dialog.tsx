import { useState } from "react";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { PaymentType } from "@/components/payment-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { exactSum, formatMoney, formatNumber, roundTiyin } from "@/lib/money";
import { tr, trv } from "@/lib/i18n";

type Item = { id: number; productName: string; quantity: number; total: number; returnedQuantity: number; returnedAmount: number };
type Sale = { id: number; venueId: number; debtAmount: number; items: Item[] };
type Done = { cashAmount: number; cardAmount: number; transferAmount: number; debtAmount: number };

const METHODS: [PaymentType, string][] = [["cash", tr("Naqd")], ["card", tr("Karta")], ["transfer", tr("O'tkazma")]];
const REASONS = ["Mijozga yoqmadi", "Yaroqsiz yoki singan", "Muddati o'tgan", "Adashib sotilgan"];

export const leftToReturn = (i: Item) => Number(exactSum([i.quantity, [i.returnedQuantity, -1]]));
/** Serverdagi hisob bilan bir xil: hammasi qaytsa, to'langan pul tiyinigacha qaytadi. */
const refundOf = (i: Item, qty: number) =>
  roundTiyin(roundTiyin(i.total * (i.returnedQuantity + qty) / i.quantity) - i.returnedAmount);

export function ReturnDialog({ sale, checkNumber, onClose, onDone }: {
  sale: Sale; checkNumber: string; onClose: () => void; onDone: () => void;
}) {
  const { toast } = useToast();
  const items = sale.items.filter(i => leftToReturn(i) > 0);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [spoiled, setSpoiled] = useState<Record<number, boolean>>({});
  const [method, setMethod] = useState<PaymentType>("cash");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const chosen = items.map(item => ({ item, n: Number(qty[item.id]) || 0 })).filter(c => c.n > 0);
  const tooMuch = chosen.find(c => c.n > leftToReturn(c.item));
  const total = exactSum(chosen.map(c => refundOf(c.item, c.n)));
  const blocker = !chosen.length ? tr("Miqdorni kiriting")
    : tooMuch ? tr("\"{0}\": ko'pi bilan {1}", tooMuch.item.productName, formatNumber(leftToReturn(tooMuch.item)))
    : !reason.trim() ? tr("Sababini yozing") : null;

  const submit = async () => {
    setBusy(true);
    try {
      const done = await apiFetch<Done>(`/api/venues/${sale.venueId}/retail/sales/${sale.id}/returns`, {
        method: "POST",
        body: JSON.stringify({
          method, reason: reason.trim(),
          items: chosen.map(c => ({ itemId: c.item.id, quantity: c.n, restock: !spoiled[c.item.id] })),
        }),
      });
      const money = -(done.cashAmount + done.cardAmount + done.transferAmount);
      toast({
        title: tr("Vozvrat yozildi"),
        description: [
          money > 0 && tr("Mijozga qaytaring: {0} ({1})", formatMoney(money), METHODS.find(m => m[0] === method)![1].toLowerCase()),
          done.debtAmount < 0 && tr("Qarzidan ayirildi: {0}", formatMoney(-done.debtAmount)),
        ].filter(Boolean).join(". "),
      });
      onDone();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogTitle className="flex items-center gap-2"><Undo2 className="h-5 w-5" />{" "}{tr("Vozvrat: chek {0}", checkNumber)}</DialogTitle>
        <DialogDescription>{tr("Qaytgan tovar sonini yozing. Tovar omborga qaytadi, puli bugungi tushumdan ayiriladi.")}</DialogDescription>

        <div className="space-y-2">
          {items.map(i => (
            <div key={i.id} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{i.productName}</p>
                  <button type="button" className="text-xs text-primary hover:underline"
                    onClick={() => setQty(q => ({ ...q, [i.id]: String(leftToReturn(i)) }))}>
                    {tr("Hammasi: {0}", formatNumber(leftToReturn(i)))}
                  </button>
                </div>
                <Input type="number" min={0} step="any" value={qty[i.id] ?? ""} placeholder="0" aria-label={tr("{0} soni", i.productName)}
                  onChange={e => setQty(q => ({ ...q, [i.id]: e.target.value }))} className="h-9 w-24 text-right" />
                <span className="w-28 text-right text-sm font-bold">{formatMoney(refundOf(i, Math.min(Number(qty[i.id]) || 0, leftToReturn(i))))}</span>
              </div>
              {Number(qty[i.id]) > 0 && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={!!spoiled[i.id]} onChange={e => setSpoiled(s => ({ ...s, [i.id]: e.target.checked }))} />
                  {tr("Yaroqsiz, omborga qaytmasin")}
                </label>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <Input value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder={tr("Qaytarish sababi *")} aria-label={tr("Qaytarish sababi")} />
          <div className="flex flex-wrap gap-1.5">
            {REASONS.map(r => <Button key={r} type="button" size="sm" variant={reason === r ? "default" : "outline"} className="h-7 text-xs" onClick={() => setReason(r)}>{trv(r)}</Button>)}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{tr("Pul qanday qaytariladi?")}</p>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map(([key, label]) => (
              <Button key={key} type="button" size="sm" variant={method === key ? "default" : "outline"} onClick={() => setMethod(key)}>{label}</Button>
            ))}
          </div>
          {sale.debtAmount > 0 && <p className="text-xs text-muted-foreground">{tr("Avval shu savdoning to'lanmagan qarzi yopiladi, ortgani mijozga beriladi.")}</p>}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3">
          <span className="font-bold">{tr("Jami:")}</span><span className="text-xl font-bold">{formatMoney(total)}</span>
        </div>
        <Button className="w-full" disabled={busy || blocker !== null} onClick={submit}>{busy ? tr("Yozilmoqda...") : blocker ?? tr("Vozvratni yozish")}</Button>
      </DialogContent>
    </Dialog>
  );
}

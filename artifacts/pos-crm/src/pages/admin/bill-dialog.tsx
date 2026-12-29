import { useState } from "react";
import type { ActiveOrder, OpenOrderItem } from "@workspace/api-client-react";
import { ArrowRightLeft, Ban, Minus, Plus, Receipt, Split } from "lucide-react";
import { MoveTableDialog } from "@/components/move-table-dialog";
import { PaymentFields, usePayment, type Payment, type PosCustomer } from "@/components/payment-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { cooking, everything, pick, place, weighed, type Bill, type Selection } from "@/lib/cafe-bills";
import { formatMoney, formatNumber } from "@/lib/money";
import { tr } from "@/lib/i18n";

const STATUS: Record<string, string> = { draft: tr("Yuborilmagan"), sent: tr("Oshxonada"), preparing: tr("Tayyorlanmoqda"), ready: tr("Tayyor"), served: tr("Uzatildi") };

/** Ochiq hisob: to'lash (hammasini yoki tanlangan taomlarni), taomni olib tashlash, bekor qilish, stolni almashtirish. */
export function BillDialog({ bill, venueId, customers, canCancel, paying, onPay, onAddDishes, onChanged, onMoved, onClose }: {
  bill: Bill; venueId: number; customers: PosCustomer[]; canCancel: boolean; paying: boolean;
  /** `parts` faqat hisobning bir qismi to'lanayotganda beriladi. Javobi: to'lov o'tdimi */
  onPay: (pay: Payment, selection: Selection, parts: { itemId: number; quantity: number }[] | null) => Promise<boolean>;
  onAddDishes?: () => void; onChanged: () => void; onMoved: (tableId: number) => void; onClose: () => void;
}) {
  const [splitting, setSplitting] = useState(false);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const all = everything(bill);
  // Hisob boshqa qurilmada o'zgargan bo'lishi mumkin: borlaridan ortig'i tanlanib qolmasin
  const chosen = splitting ? Object.fromEntries(Object.entries(picked).map(([id, n]) => [id, Math.min(n, all[Number(id)] ?? 0)])) : all;
  const now = pick(bill, chosen);
  const partial = splitting && Object.entries(all).some(([id, n]) => (chosen[Number(id)] ?? 0) !== n);
  const first = bill.orders[0];
  const pay = usePayment(now.total);
  const problem = !now.lines.length ? tr("To'lanadigan taomlarni belgilang") : pay.problem;
  const submit = async () => {
    if (await onPay(pay, now, partial ? now.lines.map(({ itemId, quantity }) => ({ itemId, quantity })) : null)) {
      pay.reset();
      setPicked({});
    }
  };

  const drop = async (question: string, path: string, body?: object) => {
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/venues/${venueId}/open-orders/${path}`, { method: "DELETE", ...(body && { body: JSON.stringify(body) }) });
      toast({ title: tr("Bekor qilindi") });
    } catch (e) {
      toast({ title: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const cancel = (o: ActiveOrder) => drop(tr("№ {0} buyurtma ({1}) bekor qilinsinmi? Uni qayta tiklab bo'lmaydi.", o.id, formatMoney(o.totalAmount)), `${o.id}`);
  // Oxirgi taom olib tashlansa, bo'sh hisob qolmasin: buyurtmaning o'zi bekor qilinadi
  const storno = (o: ActiveOrder, i: OpenOrderItem) => (o.items.length === 1 && (weighed(i.quantity) || i.quantity <= 1) ? cancel(o)
    : weighed(i.quantity) ? drop(tr("Hisobdan {0} olib tashlansinmi?", `${i.productName} (${formatNumber(i.quantity)})`), `${o.id}/items/${i.id}`, { quantity: i.quantity })
    : drop(tr("Hisobdan 1 ta {0} olib tashlansinmi?", i.productName), `${o.id}/items/${i.id}`, { quantity: 1 }));
  const step = (id: number, by: number) => setPicked((p) => ({ ...p, [id]: weighed(all[id]) ? (by > 0 ? all[id] : 0) : Math.max(0, Math.min(all[id], (chosen[id] ?? 0) + by)) }));

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open && !busy && !paying) onClose(); }}>
        <DialogContent className="max-w-lg max-h-[92vh] flex flex-col gap-3">
          <DialogHeader>
            <DialogTitle>{place(first)}</DialogTitle>
            <DialogDescription>{first.waiterName ?? tr("Kassa")}{bill.orders.length > 1 ? tr(", {0} ta buyurtma", bill.orders.length) : ""}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {bill.closed && <Button size="sm" variant={splitting ? "default" : "outline"} aria-pressed={splitting} onClick={() => { setSplitting(!splitting); setPicked({}); }}><Split className="h-4 w-4 mr-1.5" />{tr("Bo'lib to'lash")}</Button>}
            {first.tableId && <Button size="sm" variant="outline" onClick={() => setMoving(true)}><ArrowRightLeft className="h-4 w-4 mr-1.5" />{tr("Stolni almashtirish")}</Button>}
            {onAddDishes && <Button size="sm" variant="outline" onClick={onAddDishes}><Plus className="h-4 w-4 mr-1.5" />{tr("Taom qo'shish")}</Button>}
          </div>
          {splitting && <p className="text-sm text-muted-foreground">{tr("Hozir to'lanadigan taomlarni belgilang. Qolgani ochiq turadi.")}</p>}

          <div className="overflow-y-auto space-y-3 min-h-0">
            {bill.orders.map((o) => (
              <div key={o.id} className="rounded-xl border border-border p-3 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-foreground">{tr("Buyurtma № {0}", o.id)}</span>
                  {canCancel && !splitting && <button type="button" disabled={busy} onClick={() => cancel(o)} className="flex items-center gap-1 text-xs text-red-500 hover:underline disabled:opacity-50"><Ban className="h-3.5 w-3.5" />{tr("Bekor qilish")}</button>}
                </div>
                {o.notes && <p className="text-xs text-amber-600">{o.notes}</p>}
                {o.items.map((i) => (
                  <div key={i.id} className="flex items-center gap-2 text-sm">
                    <div className="flex-1 min-w-0">
                      <p className="text-foreground truncate">{formatNumber(i.quantity)}× {i.productName}</p>
                      <p className="text-xs text-muted-foreground">{STATUS[i.itemStatus ?? "draft"] ?? i.itemStatus}</p>
                    </div>
                    <span className="text-foreground whitespace-nowrap">{formatMoney(i.total)}</span>
                    {splitting ? (
                      <div className="flex items-center gap-1">
                        <Button size="icon" variant="outline" className="h-8 w-8" aria-label={tr("{0}: kamaytirish", i.productName)} disabled={!chosen[i.id]} onClick={() => step(i.id, -1)}><Minus className="h-3.5 w-3.5" /></Button>
                        <span className="min-w-6 text-center font-bold text-foreground">{formatNumber(chosen[i.id] ?? 0)}</span>
                        <Button size="icon" variant="outline" className="h-8 w-8" aria-label={tr("{0}: ko'paytirish", i.productName)} disabled={(chosen[i.id] ?? 0) >= i.quantity} onClick={() => step(i.id, 1)}><Plus className="h-3.5 w-3.5" /></Button>
                      </div>
                    ) : canCancel ? (
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-red-500" title={tr("Bittasini olib tashlash")} aria-label={tr("{0}: bittasini olib tashlash", i.productName)} disabled={busy} onClick={() => storno(o, i)}><Minus className="h-4 w-4" /></Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="border-t border-border pt-3 space-y-2">
            {now.service > 0 && <div className="flex justify-between text-sm text-muted-foreground"><span>{tr("Shundan xizmat haqi")}</span><span>{formatMoney(now.service)}</span></div>}
            <div className="flex justify-between text-xl font-bold text-foreground"><span>{partial ? tr("Hozir to'lanadi") : tr("Jami")}</span><span>{formatMoney(now.total)}</span></div>
            {partial && <div className="flex justify-between text-sm text-muted-foreground"><span>{tr("Butun hisob")}</span><span>{formatMoney(bill.total)}</span></div>}
            {!bill.closed ? <p className="text-sm text-muted-foreground text-center py-2">{tr("Hisobni afitsiant kassaga topshirgach to'lov olinadi")}</p> : (
              <>
                {cooking(bill, chosen) && <p className="text-xs font-medium text-amber-600">{tr("Oshxonada hali tayyor bo'lmagan taom bor. To'lov olinsa, u oshpaz ro'yxatidan chiqadi.")}</p>}
                <PaymentFields pay={pay} customers={customers} />
                <Button variant="success" className="h-12 w-full text-base" disabled={busy || paying || !!problem} onClick={submit}>
                  <Receipt className="mr-2 h-5 w-5" />
                  {paying ? tr("Yuklanmoqda...") : problem ?? (pay.debt > 0 ? tr("To'lovni olish ({0} qarz)", formatMoney(pay.debt)) : tr("To'lovni olish"))}
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {moving && <MoveTableDialog venueId={venueId} order={first} onMoved={(id) => { setMoving(false); onMoved(id); }} onClose={() => setMoving(false)} />}
    </>
  );
}

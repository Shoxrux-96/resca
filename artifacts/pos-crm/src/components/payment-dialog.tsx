import { Banknote, CreditCard, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { tr } from "@/lib/i18n";

export type PaymentType = "cash" | "card" | "transfer";
const TYPES = [["cash", tr("Naqd"), Banknote], ["card", tr("Karta"), CreditCard], ["transfer", tr("O'tkazma"), Landmark]] as const;

/** Buyurtma topshirilganda: tanlov bosilishi bilan savdo yopiladi va tushumga yoziladi. */
export function PaymentDialog({ order, busy, onPick, onClose }: {
  order: { id: number; totalAmount: number }; busy: boolean; onPick: (type: PaymentType) => void; onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogTitle>{tr("Mijoz qanday to'ladi?")}</DialogTitle>
        <DialogDescription>{tr("Buyurtma #{0} · {1}. Tanlangach, buyurtma topshirilgan hisoblanadi.", order.id, formatMoney(order.totalAmount))}</DialogDescription>
        <div className="grid grid-cols-3 gap-2">
          {TYPES.map(([type, label, Icon]) => (
            <Button key={type} variant="outline" className="h-16 flex-col gap-1" disabled={busy} onClick={() => onPick(type)}>
              <Icon className="h-5 w-5" /> {label}
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

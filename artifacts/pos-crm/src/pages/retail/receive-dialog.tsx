import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { exactSum, formatMoney, formatNumber } from "@/lib/money";
import { isCountUnit, stockText } from "@/lib/stock";
import { tr, trv } from "@/lib/i18n";

type Product = {
  id: number; name: string; price: number; costPrice?: number | null; lastCostPrice?: number | null; stock: number | null;
  unit: string; packUnit: string | null; packSize: number; isScale: boolean;
};

/** Bor mahsulotning yangi kelgan miqdori: alohida partiya bo'lib qoldiqqa qo'shiladi. */
export function ReceiveDialog({ product: p, canPrice, onClose, onSaved }: { product: Product; canPrice: boolean; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const hasPack = !!p.packUnit && p.packSize > 1 && !p.isScale;
  const [form, setForm] = useState({ quantity: "", byPack: false, cost: String(p.lastCostPrice || p.costPrice || ""), price: String(p.price), expiry: "" });
  const [saving, setSaving] = useState(false);
  // Aloqa uzilib qayta bosilsa, server bu kirimni ikkinchi marta qo'shmaydi
  const [requestId] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const set = (patch: Partial<typeof form>) => setForm(f => ({ ...f, ...patch }));

  const base = Number(exactSum([[form.quantity || 0, form.byPack ? p.packSize : 1]]));
  const problem = !(base > 0) ? tr("Kelgan miqdorni yozing")
    : isCountUnit(p.unit) && !p.isScale && !Number.isInteger(base) ? tr("Miqdor butun {0} bo'lsin", trv(p.unit))
    : form.cost === "" ? tr("Tan narxni yozing")
    : canPrice && !(Number(form.price) > 0) ? tr("Sotuv narxini yozing") : null;

  const save = async () => {
    setSaving(true);
    try {
      await apiFetch(`/api/retail/products/${p.id}/receive`, {
        method: "POST",
        body: JSON.stringify({ quantity: base, unitCost: Number(form.cost), expiryDate: form.expiry || null, requestId, ...(canPrice && { price: Number(form.price) }) }),
      });
      toast({ title: tr("Kirim yozildi"), description: `${p.name}: +${formatNumber(base)} ${p.unit}` });
      onSaved();
    } catch (e) {
      toast({ title: tr("Xato"), description: (e as Error).message, variant: "destructive" });
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o && !saving) onClose(); }}>
      <DialogContent className="max-h-[92dvh] max-w-sm overflow-y-auto">
        <DialogTitle>{tr("Kirim: {0}", p.name)}</DialogTitle>
        <DialogDescription>{tr("Hozirgi qoldiq: {0}", p.stock == null ? tr("yuritilmaydi") : stockText(p))}</DialogDescription>
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (!problem && !saving) save(); }}>
          <label className="block space-y-1 text-sm"><span>{tr("Kelgan miqdor *")}</span>
            <span className="flex gap-2">
              <Input autoFocus type="number" min="0" step="any" value={form.quantity} onChange={e => set({ quantity: e.target.value })} placeholder="0" />
              {hasPack
                ? <select aria-label={tr("Birlik")} value={form.byPack ? "pack" : "unit"} onChange={e => set({ byPack: e.target.value === "pack" })} className="h-9 rounded-md border border-input bg-input px-2 text-sm">
                    <option value="unit">{trv(p.unit)}</option><option value="pack">{trv(p.packUnit)}</option>
                  </select>
                : <span className="self-center text-muted-foreground">{trv(p.unit)}</span>}
            </span>
          </label>
          {form.byPack && base > 0 && <p className="text-xs text-muted-foreground">= {formatNumber(base)} {trv(p.unit)}</p>}
          <label className="block space-y-1 text-sm"><span>{tr("Tan narx (1 {0}) *", trv(p.unit))}</span>
            <Input type="number" min="0" step="any" value={form.cost} onChange={e => set({ cost: e.target.value })} placeholder="0" />
          </label>
          {canPrice
            ? <label className="block space-y-1 text-sm"><span>{tr("Sotuv narxi (1 {0}) *", trv(p.unit))}</span>
                <Input type="number" min="0" step="any" value={form.price} onChange={e => set({ price: e.target.value })} />
              </label>
            : <p className="text-sm text-muted-foreground">{tr("Sotuv narxi: {0}", formatMoney(p.price))}</p>}
          <label className="block space-y-1 text-sm"><span>{tr("Yaroqlilik muddati")}</span>
            <Input type="date" value={form.expiry} onChange={e => set({ expiry: e.target.value })} />
          </label>
          {base > 0 && form.cost !== "" && <p className="text-sm font-medium">{tr("Jami: {0}", formatMoney(exactSum([[base, form.cost]])))}</p>}
          <Button type="submit" className="w-full" disabled={!!problem || saving}>{saving ? tr("Saqlanmoqda...") : problem ?? tr("Qo'shish")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

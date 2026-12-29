import { useState } from "react";
import { ArrowRightLeft, Banknote, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput, localPhone, phoneValid } from "@/components/phone-input";
import { formatMoney, roundTiyin } from "@/lib/money";
import { tr } from "@/lib/i18n";

export type PosCustomer = { id: number; name: string; phone?: string | null; totalDebt?: number };
type Method = "cash" | "card" | "transfer";
const METHODS = [["cash", tr("Naqd"), Banknote, "text-green-600"], ["card", tr("Karta"), CreditCard, "text-blue-600"], ["transfer", tr("O'tkazma"), ArrowRightLeft, "text-purple-600"]] as const;
const EMPTY = { method: null as Method | null, debtOn: false, cash: "", card: "", transfer: "", name: "", phone: "", customerId: null as number | null };

/** Kassa to'lovi (do'kon va kafe uchun bitta): naqd, karta, o'tkazma yoki bir qismi to'lanib, qolgani qarzga. */
export function usePayment(total: number) {
  const [form, setForm] = useState(EMPTY);
  const set = (patch: Partial<typeof EMPTY>) => setForm(f => ({ ...f, ...patch }));
  const part = (key: Method) => (form.debtOn ? Number(form[key]) || 0 : form.method === key ? total : 0);
  const cash = part("cash"), card = part("card"), transfer = part("transfer");
  const paid = roundTiyin(cash + card + transfer);
  const debt = form.debtOn ? Math.max(0, roundTiyin(total - paid)) : 0;
  const change = cash > 0 ? Math.max(0, roundTiyin(paid - total)) : 0;
  const only = [cash, card, transfer].filter(v => v > 0).length === 1;
  const type: Method | "mixed" = only ? (cash ? "cash" : card ? "card" : "transfer") : "mixed";
  const problem =
    !form.debtOn && !form.method ? tr("To'lov usulini tanlang")
    : cash < 0 || card < 0 || transfer < 0 ? tr("Summani raqam bilan yozing")
    : roundTiyin(card + transfer) > total ? tr("Karta va o'tkazma summadan oshib ketdi")
    : debt > 0 && !form.name.trim() ? tr("Mijoz ismini kiriting")
    : debt > 0 && !phoneValid(form.phone) ? tr("Mijoz telefonini to'liq yozing")
    : null;
  return { form, set, total, cash, card, transfer, paid, debt, change, type, problem, reset: () => setForm(EMPTY) };
}
export type Payment = ReturnType<typeof usePayment>;

export function PaymentFields({ pay, customers }: { pay: Payment; customers: PosCustomer[] }) {
  const { form, set, debt, change } = pay;
  const [listOpen, setListOpen] = useState(false);
  const q = form.name.trim().toLowerCase();
  const found = listOpen && q ? customers.filter(c => c.name.toLowerCase().includes(q) || c.phone?.includes(q)) : [];
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="text-xs font-medium text-muted-foreground">{tr("To'lov usuli")}</div>
        <button type="button" role="switch" aria-checked={form.debtOn} className="flex items-center gap-1.5 text-xs text-muted-foreground"
          onClick={() => set({ debtOn: !form.debtOn, cash: "", card: "", transfer: "" })}>
          {tr("Qarzga")}
          <span className={`relative h-5 w-9 rounded-full transition-colors ${form.debtOn ? "bg-primary" : "bg-muted-foreground/40"}`}>
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${form.debtOn ? "translate-x-4" : ""}`} />
          </span>
        </button>
      </div>

      {!form.debtOn ? (
        // Oddiy to'lov: tanlangan usulga doim joriy jami summa yoziladi
        <div className="flex gap-1.5">
          {METHODS.map(([key, label, Icon, color]) => (
            <Button key={key} type="button" size="sm" variant={form.method === key ? "default" : "outline"} aria-pressed={form.method === key} onClick={() => set({ method: key })} className="flex-1 text-xs">
              <Icon className={`mr-1 h-3.5 w-3.5 ${form.method === key ? "" : color}`} /> {label}
            </Button>
          ))}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="space-y-1.5 rounded-lg border border-red-500/30 bg-red-500/10 p-2">
            <div className="relative">
              <Input value={form.name} placeholder={tr("Mijoz ismi *")} aria-label={tr("Mijoz ismi *")} autoComplete="off" className="h-8 bg-input text-sm"
                onChange={e => { set({ name: e.target.value, customerId: null }); setListOpen(true); }} onFocus={() => setListOpen(!form.customerId)} onBlur={() => setListOpen(false)} />
              {found.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-50 mt-0.5 max-h-32 overflow-y-auto rounded-md border border-border bg-popover shadow-lg">
                  {found.map(c => (
                    // onMouseDown: maydon fokusi yo'qolib ro'yxat yopilguncha tanlansin
                    <button key={c.id} type="button" className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                      onMouseDown={e => { e.preventDefault(); set({ customerId: c.id, name: c.name, phone: c.phone || "" }); setListOpen(false); }}>
                      <span><span className="block font-medium">{c.name}</span>{c.phone && <span className="text-muted-foreground">+998{localPhone(c.phone)}</span>}</span>
                      {!!c.totalDebt && c.totalDebt > 0 && <span className="font-medium text-red-500">{formatMoney(c.totalDebt)}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <PhoneInput value={form.phone} onChange={phone => set({ phone })} className="h-8 text-sm" prefixClassName="px-2.5 text-xs" />
            {form.customerId && <div className="text-[10px] text-emerald-600">{tr("✓ Mavjud mijoz tanlandi")}</div>}
          </div>
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium text-muted-foreground">{tr("Qisman to'lov (ixtiyoriy)")}</div>
            <button type="button" onClick={() => set({ cash: "", card: "", transfer: "" })} className="text-[10px] text-red-500 hover:underline">{tr("Hammasi qarzga")}</button>
          </div>
          <div className="space-y-1">
            {METHODS.map(([key, label, Icon, color]) => (
              <label key={key} className="flex items-center gap-2">
                <span className="flex w-20 shrink-0 items-center gap-1 text-xs"><Icon className={`h-3 w-3 ${color}`} />{label}</span>
                <Input type="number" min={0} value={form[key]} onChange={e => set({ [key]: e.target.value })} placeholder="0" className="h-7 flex-1 text-sm" />
              </label>
            ))}
          </div>
          {debt > 0 && (
            <div className="flex items-center justify-between rounded border border-red-500/30 bg-red-500/10 p-1.5 text-red-500">
              <span className="text-xs">{tr("Qarz qoladi:")}</span><span className="text-sm font-bold">{formatMoney(debt)}</span>
            </div>
          )}
          {change > 0 && <div className="flex justify-between text-sm"><span className="text-muted-foreground">{tr("Qaytim:")}</span><b>{formatMoney(change)}</b></div>}
        </div>
      )}
    </div>
  );
}

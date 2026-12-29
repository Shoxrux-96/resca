import { useEffect, useMemo, useState } from "react";
import { ClipboardList, LayoutDashboard, MonitorSmartphone, Users } from "lucide-react";
import { Money } from "@/components/money";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, formatId } from "@/lib/api";
import { useLive } from "@/lib/live";
import { exactSum, formatMoney } from "@/lib/money";
import { STATUS } from "./customer-orders";
import type { Order } from "./order-receipt";
import { PanelHeader, PanelState, Section, Stat } from "./panel-kit";
import { tr } from "@/lib/i18n";

type Sale = {
  id: number; returnOf: number | null; cashierId: number | null; customerName: string | null; debtCustomerName: string | null; totalAmount: number;
  paymentType: string; cardAmount: number; transferAmount: number; debtAmount: number; createdAt: string;
};
type Collected = { userId: number | null; total: number; cash: number; card: number; transfer: number };
type Data = { day: string; sales: Sale[]; collected: Collected[]; orders: Order[] };

const PAY: Record<string, string> = { cash: tr("Naqd"), card: tr("Karta"), transfer: tr("O'tkazma"), mixed: tr("Aralash"), debt: tr("Qarz") };
const time = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
const minus = (n: number): number[] => [n, -1];

/** Kartada va o'tkazmada tushgani; qarz va shulardan qolgani naqd (mijozga qaytim berilgan bo'lsa, u hisobga kirmaydi). */
function split(s: Sale) {
  const rest = exactSum([s.totalAmount, minus(s.debtAmount)]);
  if (s.paymentType === "card") return { cash: "0", bank: rest };
  if (s.paymentType === "transfer") return { cash: "0", bank: rest };
  if (s.paymentType === "debt") return { cash: "0", bank: "0" };
  const bank = exactSum([s.cardAmount, s.transferAmount]);
  return { cash: exactSum([rest, [bank, -1]]), bank };
}

function localDay() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function CashierPanel() {
  const { user } = useAuth();
  const venueId = user?.venueId;
  const live = useLive();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!venueId) return;
    let active = true;
    const day = localDay();
    Promise.all([
      apiFetch<Sale[]>(`/api/venues/${venueId}/retail/sales?day=${day}`),
      apiFetch<{ collectors: Collected[] }>(`/api/venues/${venueId}/debt-payments?start=${day}&end=${day}`),
      apiFetch<Order[]>("/api/retail/customer-orders"),
    ])
      .then(([sales, debts, orders]) => { if (active) { setData({ day, sales, collected: debts.collectors, orders }); setError(""); } })
      .catch((e: Error) => { if (active) setError(e.message || tr("Ma'lumotni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [venueId, live]);

  const mine = useMemo(() => {
    if (!data) return null;
    const sales = data.sales.filter(s => s.cashierId === user?.id);
    const parts = sales.map(split);
    const debts = data.collected.find(c => c.userId === user?.id) ?? { total: 0, cash: 0, card: 0, transfer: 0 };
    return {
      sales, debts, count: sales.filter(s => !s.returnOf).length,
      returned: exactSum(sales.filter(s => s.returnOf).map(s => minus(s.totalAmount))),
      total: exactSum(sales.map(s => s.totalAmount)),
      cash: exactSum([...parts.map(p => p.cash), debts.cash]),
      bank: exactSum([...parts.map(p => p.bank), debts.card, debts.transfer]),
      onDebt: exactSum(sales.map(s => s.debtAmount)),
    };
  }, [data, user?.id]);

  if (!data || !mine) return <PanelState error={error} />;
  const waiting = data.orders.filter(o => !["delivered", "cancelled"].includes(o.status));

  return (
    <div className="space-y-6">
      <PanelHeader title={tr("Kassa paneli")} icon={LayoutDashboard} actions={[
        { href: "/retail/pos", label: tr("Sotish"), icon: MonitorSmartphone },
        { href: "/retail/customer-orders", label: tr("Mijoz buyurtmalari"), icon: ClipboardList },
        { href: "/retail/debts", label: tr("Mijozlar va qarz"), icon: Users },
      ]} />
      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={tr("Mening savdom")} note={tr("{0} ta sotuv{1}", mine.count, mine.returned !== "0" ? ` ${tr("· vozvrat {0}", formatMoney(mine.returned))}` : "")}><Money value={mine.total} /></Stat>
        <Stat label={tr("Naqd tushgan pul")} note={tr("savdo va undirilgan qarz")}><Money value={mine.cash} /></Stat>
        <Stat label={tr("Karta va o'tkazma")} note={tr("savdo va undirilgan qarz")}><Money value={mine.bank} /></Stat>
        <Stat label={tr("Qarzga berganim")} note={tr("Undirgan qarzim: {0}", formatMoney(mine.debts.total))}><Money value={mine.onDebt} /></Stat>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Section title={tr("Kutayotgan mijoz buyurtmalari ({0})", waiting.length)} link={{ href: "/retail/customer-orders", label: tr("Hammasi") }}
          empty={waiting.length ? null : tr("Kutayotgan buyurtma yo'q")}>
          <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Mijoz")}</th><th className="p-3 font-medium">{tr("Telefon")}</th><th className="p-3 text-right font-medium">{tr("Summasi")}</th><th className="p-3 font-medium">{tr("Holati")}</th></tr></thead>
          <tbody>
            {waiting.slice(0, 8).map(o => (
              <tr key={o.id} className="border-b last:border-0">
                <td className="max-w-40 truncate p-3 font-medium">{o.name}</td>
                <td className="p-3">{o.phone ? <a href={`tel:${o.phone}`} className="text-primary hover:underline">{o.phone}</a> : "—"}</td>
                <td className="p-3 text-right font-bold">{formatMoney(o.totalAmount)}</td>
                <td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS[o.status]?.cls ?? ""}`}>{STATUS[o.status]?.label ?? o.status}</span></td>
              </tr>
            ))}
          </tbody>
        </Section>
        <Section title={tr("Oxirgi sotuvlarim")} link={{ href: "/retail/daily-sales", label: tr("Kunlik sotuvlar") }}
          empty={mine.sales.length ? null : tr("Bugun hali sotuv qilmadingiz")}>
          <thead><tr className="border-b bg-muted/50 text-left"><th className="p-3 font-medium">{tr("Chek")}</th><th className="p-3 font-medium">{tr("Vaqti")}</th><th className="p-3 font-medium">{tr("Mijoz")}</th><th className="p-3 font-medium">{tr("To'lov")}</th><th className="p-3 text-right font-medium">{tr("Summasi")}</th></tr></thead>
          <tbody>
            {mine.sales.slice(0, 8).map(s => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="p-3 font-mono text-muted-foreground">{formatId(s.id)}</td>
                <td className="p-3">{time(s.createdAt)}</td>
                <td className="max-w-40 truncate p-3">{s.customerName || s.debtCustomerName || "—"}</td>
                <td className="p-3">{s.returnOf ? `${tr("Vozvrat ·")} ` : ""}{PAY[s.paymentType] ?? s.paymentType}{s.debtAmount > 0 && s.paymentType !== "debt" ? ` ${tr("+ qarz")}` : ""}</td>
                <td className="p-3 text-right font-bold">{formatMoney(s.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </Section>
      </div>
    </div>
  );
}

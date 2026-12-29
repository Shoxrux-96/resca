import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, CreditCard } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { tr, trv } from "@/lib/i18n";

type Plan = {
  id: number; name: string; description: string | null;
  monthlyPrice: number; yearlyPrice: number; featuresJson: string | null;
};
type Subscription = {
  tariffPlanId: number; startDate: string; endDate: string; billingCycle: string; tariffPlan: Plan | null;
};

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n) + ` ${tr("so'm")}`;
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
};
function features(plan: Plan | null): string[] {
  try { return JSON.parse(plan?.featuresJson || "[]").map(trv); } catch { return []; }
}

function FeatureList({ plan }: { plan: Plan | null }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {features(plan).map(f => (
        <li key={f} className="flex gap-2"><Check className="h-4 w-4 mt-0.5 shrink-0 text-green-500" /> {f}</li>
      ))}
    </ul>
  );
}

export default function TariffTab({ venueId }: { venueId: number }) {
  const [data, setData] = useState<{ sub: Subscription | null; plans: Plan[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<Subscription | null>(`/api/venues/${venueId}/subscription`),
      apiFetch<Plan[]>("/api/tariff-plans?vertical=retail"),
    ])
      .then(([sub, plans]) => { if (active) setData({ sub, plans }); })
      .catch(err => { if (active) setError(err.message || tr("Tarifni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [venueId]);

  if (error) return <Card><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>;
  if (!data) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  const { sub, plans } = data;
  const daysLeft = sub ? Math.ceil((new Date(sub.endDate).getTime() - Date.now()) / 86_400_000) : 0;
  const yearly = sub?.billingCycle === "yearly";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" />{" "}{tr("Joriy tarif")}</CardTitle>
        </CardHeader>
        <CardContent>
          {!sub ? (
            <p className="text-muted-foreground">{tr("Faol tarif yo'q")}</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-bold">{sub.tariffPlan?.name || "—"}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${daysLeft > 0 ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                    {daysLeft > 0 ? tr("Faol") : tr("Muddati tugagan")}
                  </span>
                </div>
                <dl className="mt-3 text-sm">
                  {[
                    [tr("Narxi"), `${fmt((yearly ? sub.tariffPlan?.yearlyPrice : sub.tariffPlan?.monthlyPrice) ?? 0)} / ${yearly ? tr("yil") : tr("oy")}`],
                    [tr("Boshlangan"), fmtDate(sub.startDate)],
                    [tr("Tugaydi"), fmtDate(sub.endDate)],
                    [tr("Qolgan"), daysLeft > 0 ? tr("{0} kun", daysLeft) : "—"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-2 py-2 border-b border-dashed">
                      <dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <FeatureList plan={sub.tariffPlan} />
            </div>
          )}
        </CardContent>
      </Card>

      <div>
        <h2 className="font-semibold">{tr("Do'kon uchun tariflar")}</h2>
        <p className="text-sm text-muted-foreground mb-3">{tr("Tarifni o'zgartirish yoki uzaytirish uchun resca.uz administratoriga murojaat qiling.")}</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map(p => {
            const current = sub?.tariffPlanId === p.id;
            return (
              <Card key={p.id} className={current ? "border-primary ring-1 ring-primary" : ""}>
                <CardContent className="p-4 space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{p.name}</span>
                      {current && <span className="text-xs text-primary font-medium">{tr("Joriy")}</span>}
                    </div>
                    {p.description && <p className="text-xs text-muted-foreground mt-1">{trv(p.description)}</p>}
                  </div>
                  <div>
                    <div className="text-xl font-bold">{p.monthlyPrice > 0 ? tr("{0} / oy", fmt(p.monthlyPrice)) : tr("Bepul")}</div>
                    {p.yearlyPrice > 0 && <div className="text-xs text-muted-foreground">{tr("{0} / yil", fmt(p.yearlyPrice))}</div>}
                  </div>
                  <FeatureList plan={p} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

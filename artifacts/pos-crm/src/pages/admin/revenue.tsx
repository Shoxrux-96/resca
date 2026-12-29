import { Money } from "@/components/money";
import { compact, exactSum, formatNumber } from "@/lib/money";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend,
} from "recharts";
import { AlertTriangle, TrendingUp, TrendingDown, DollarSign, Calendar, Package } from "lucide-react";
import { tr } from "@/lib/i18n";

type ChartPoint = { label: string; revenue: number; expenses: number; profit: number };
type Summary = { totalRevenueExact: string; netProfitExact: string; costExact: string; otherExact: string; lossExact: string; purchasesExact: string; missingCost: string[]; periodLabel: string };

const fmt = formatNumber;

type Period = "day" | "month" | "year";

export default function AdminRevenue() {
  const { user, token } = useAuth();
  const venueId = user?.venueId ?? 0;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const [period, setPeriod] = useState<Period>("month");

  const { data: summary } = useQuery<Summary>({
    queryKey: ["finance-summary", venueId, period],
    enabled: !!venueId && !!token,
    queryFn: async () => { const r = await fetch(`/api/venues/${venueId}/finance/summary?period=${period}`, { headers }); return r.json(); },
  });

  const { data: chart = [] } = useQuery<ChartPoint[]>({
    queryKey: ["finance-chart", venueId, period],
    enabled: !!venueId && !!token,
    queryFn: async () => { const r = await fetch(`/api/venues/${venueId}/finance/chart?period=${period}`, { headers }); return r.json(); },
  });

  const profitIsPositive = Number(summary?.netProfitExact ?? 0) >= 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-foreground">{tr("Daromad va Sof foyda")}</h1>
        <p className="text-muted-foreground text-sm mt-1">{`${tr("Moliyaviy ko'rsatkichlar")}${summary ? ` · ${summary.periodLabel}` : ""}`}</p>
      </div>

      {/* Period tabs */}
      <div className="flex gap-1.5">
        {([["day", tr("Bugun")], ["month", tr("Oylik")], ["year", tr("Yillik")]] as [Period, string][]).map(([p, l]) => (
          <button key={p} onClick={() => setPeriod(p)}
            className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors ${period === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground bg-muted"}`}>
            {l}
          </button>
        ))}
      </div>

      {/* Sof foyda = daromad - tannarx - boshqa xarajatlar - isrof */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          { label: tr("Daromad"), note: tr("Sotuvlar summasi"), value: summary?.totalRevenueExact, color: "text-green-500", icon: TrendingUp },
          { label: tr("Sotilganlar tannarxi"), note: tr("Ketgan masalliq va tovarlar narxi"), value: summary?.costExact, color: "text-amber-500", icon: Package },
          { label: tr("Boshqa xarajatlar"), note: Number(summary?.lossExact) > 0 ? tr("shundan isrof {0} so'm", fmt(Number(summary!.lossExact))) : tr("Ish haqi, ijara, kommunal va boshqalar"),
            value: summary && exactSum([summary.otherExact, summary.lossExact]), color: "text-red-500", icon: TrendingDown },
          { label: tr("Sof foyda"), note: tr("Daromad − tannarx − xarajatlar"), value: summary?.netProfitExact, color: profitIsPositive ? "text-green-500" : "text-red-500", icon: DollarSign },
        ]).map(({ label, note, value, color, icon: Icon }) => (
          <Card key={label} className="border-border bg-card">
            <CardContent className="px-4 pb-3 pt-4">
              <div className="mb-1 flex items-center justify-between"><span className="text-xs text-muted-foreground">{label}</span><Icon className={`h-4 w-4 ${color}`} /></div>
              <Money value={value ?? 0} size={1.5} className={color} />
              <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {summary && Number(summary.purchasesExact) > 0 && (
        <p className="text-sm text-muted-foreground">{tr("Shu davrda omborga {0} so'mlik yuk olingan. U foydadan birdan emas, sotilgan sari tannarx bo'lib ayiriladi.", fmt(Number(summary.purchasesExact)))}</p>
      )}
      {!!summary?.missingCost.length && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <span>{tr("Tannarxi kiritilmagan, shuning uchun foyda haqiqiydan katta ko'rinyapti: {0}. Mahsulotga retsept yoki tan narx yozing.", summary.missingCost.join(", "))}</span>
        </p>
      )}

      {/* Revenue + Expenses bar chart */}
      {chart.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-3 sm:p-4">
          <h3 className="text-sm font-semibold text-foreground mb-3">{tr("Daromad va xarajat (tannarx bilan)")}</h3>
          <div className="h-52 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} tickFormatter={compact} />
                <Tooltip contentStyle={{ background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", border: "1px solid hsl(var(--border))", borderRadius: 8 }}
                  formatter={(v: number, name: string) => [tr("{0} so'm", fmt(v)), name === "revenue" ? tr("Daromad") : tr("Xarajat")]} />
                <Legend formatter={(v) => v === "revenue" ? tr("Daromad") : tr("Xarajat")} />
                <Bar dataKey="revenue" fill="#22c55e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Profit line chart */}
      {chart.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-3 sm:p-4">
          <h3 className="text-sm font-semibold text-foreground mb-3">{tr("Sof foyda dinamikasi")}</h3>
          <div className="h-48 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} tickFormatter={compact} />
                <Tooltip contentStyle={{ background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", border: "1px solid hsl(var(--border))", borderRadius: 8 }}
                  formatter={(v: number) => [tr("{0} so'm", fmt(v)), tr("Sof foyda")]} />
                <Line type="monotone" dataKey="profit" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={{ r: 3, fill: "hsl(var(--primary))" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Period info */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Calendar className="h-3.5 w-3.5" />
        <span>
          {period === "day" ? tr("Bugungi kunlik ma'lumot (soatlik)") :
           period === "month" ? tr("Joriy oy ma'lumotlari (kunlik)") :
           tr("Joriy yil ma'lumotlari (oylik)")}
        </span>
      </div>
    </div>
  );
}

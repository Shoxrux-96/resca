import { Money } from "@/components/money";
import { formatMoney } from "@/lib/money";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Bar, CartesianGrid, ComposedChart, ErrorBar, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, Brain, CheckCircle2, ChefHat, ChevronLeft, ChevronRight, FileDown, Info,
  Loader2, Lock, Package, ShoppingCart, Sparkles, TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { periodLabel, printPurchaseList, printReport, type AdviceReport } from "./report-print";

const num = (n: number) => new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 2 }).format(n);
const sum = formatMoney;
const short = (n: number) => n >= 1e6 ? `${num(n / 1e6)} mln` : n >= 1e3 ? `${num(n / 1e3)} ming` : num(n);
// "2026-12-24" ni brauzer UTC deb o'qimasligi uchun
const day = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU", options);

/** ISO sanani kunlarga suradi. */
function shift(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type Tab = "dashboard" | "forecast" | "report" | "demand" | "inventory" | "recipe";
type Model = { name: string; isMl: boolean; tests: number; errorPct: number | null } | null;
type Advice = { configured: boolean; report: (AdviceReport & { createdAt: string; canRefresh: boolean }) | null };

function useAi(venueId: number, endpoint: string) {
  const [state, setState] = useState<{ key: string; data?: any; error?: string; locked?: boolean }>({ key: "" });
  const live = useLive();
  const load = useCallback(async (alive: () => boolean) => {
    try {
      const token = JSON.parse(localStorage.getItem("restoCrm_auth") ?? "{}").token;
      const res = await fetch(`/api/venues/${venueId}/ai/${endpoint}`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!alive()) return;
      setState(res.ok
        ? { key: endpoint, data: body.data }
        : { key: endpoint, error: body.detail ?? `Server xatosi (${res.status})`, locked: res.status === 403 });
    } catch {
      if (alive()) setState({ key: endpoint, error: "Serverga ulanib bo'lmadi" });
    }
  }, [venueId, endpoint]);

  useEffect(() => {
    if (!venueId) return;
    let alive = true;
    load(() => alive);
    return () => { alive = false; };
  }, [load, venueId, live]);

  // Boshqa davrning eski raqamlari yangi davr nomi ostida ko'rinmasin
  return state.key === endpoint ? state : { key: endpoint };
}

function View({ state, children }: { state: ReturnType<typeof useAi>; children: (data: any) => ReactNode }) {
  if (state.data) return <>{children(state.data)}</>;
  if (!state.error) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="ml-3 text-muted-foreground">Hisoblanmoqda...</span>
      </div>
    );
  }
  const Icon = state.locked ? Lock : AlertTriangle;
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Icon className="h-12 w-12 text-muted-foreground mb-4" />
      <h3 className="text-lg font-semibold mb-2">{state.locked ? "AI funksiyalar yopiq" : "Ma'lumot yuklanmadi"}</h3>
      <p className="text-muted-foreground text-sm max-w-md">{state.error}</p>
    </div>
  );
}

function Stat({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <Card><CardContent className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-lg font-bold">{children}</div>
      {note && <div className="text-xs text-muted-foreground mt-0.5">{note}</div>}
    </CardContent></Card>
  );
}

function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground flex items-center gap-2">{title}</CardTitle></CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Change({ pct }: { pct: number | null | undefined }) {
  if (pct == null) return <span>solishtirishga ma'lumot yo'q</span>;
  if (Math.abs(pct) < 0.05) return <span>o'zgarmagan</span>;
  const Icon = pct >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="flex items-center gap-1">
      <Icon className={`h-3.5 w-3.5 ${pct >= 0 ? "text-green-500" : "text-red-500"}`} />
      {num(Math.abs(Number(pct.toFixed(1))))}% {pct >= 0 ? "ko'p" : "kam"}
    </span>
  );
}

/** Qaysi model ishlagani va o'tgan kunlarda qancha adashgani. */
function ModelNote({ model, target }: { model: Model; target: string }) {
  if (!model) return null;
  return (
    <p className="text-xs text-muted-foreground flex items-start gap-1.5">
      <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>
        Usul: <b>{model.name}</b>.{" "}
        {model.errorPct == null
          ? "Aniqligini o'lchash uchun savdo tarixi hali yetarli emas."
          : `O'tgan kunlarda ${model.tests} marta sinaldi: ${target} o'rtacha ${num(model.errorPct)}% ga adashgan.`}
      </span>
    </p>
  );
}

function Dashboard({ venueId }: { venueId: number }) {
  return (
    <View state={useAi(venueId, "dashboard")}>{(data) => (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Bugungi savdo"><Money value={data.stats.todaySales} size={1.125} /></Stat>
          <Stat label="Haftalik o'zgarish" note="oxirgi 7 kun, undan oldingi 7 kunga nisbatan">
            {data.stats.weeklyGrowth == null ? "—" : <Change pct={data.stats.weeklyGrowth} />}
          </Stat>
          <Stat label="Mahsulotlar">{data.stats.totalProducts}</Stat>
          <Stat label="Kam qolganlar"><span className="text-amber-500">{data.stats.lowStockCount}</span></Stat>
        </div>
        <Section title="Prognoz modeli holati">
          <p className="text-sm">
            Savdo tarixi: <b>{data.historyDays} kun</b>.{" "}
            {data.historyDays < data.minDays
              ? `Prognoz ${data.minDays} kunlik tarixdan keyin ochiladi, ML modellar ${data.mlDays} kundan keyin qo'shiladi.`
              : data.historyDays < data.mlDays
                ? `Hozir statistik usullar ishlayapti, ML modellar ${data.mlDays} kundan keyin qo'shiladi.`
                : "ML modellar ishlayapti: har kuni qayta o'rgatiladi va eng aniqi tanlanadi."}
          </p>
          <div className="h-2 rounded-full bg-muted mt-3 overflow-hidden">
            <div className="h-full bg-primary" style={{ width: `${Math.min(100, (data.historyDays / data.mlDays) * 100)}%` }} />
          </div>
        </Section>
      </div>
    )}</View>
  );
}

function Forecast({ venueId }: { venueId: number }) {
  return (
    <View state={useAi(venueId, "sales-forecast")}>{(data) => {
      if (!data.forecast.length) {
        return (
          <p className="text-muted-foreground text-center py-8">
            Prognoz uchun kamida {data.minDays} kunlik savdo tarixi kerak (bugundan tashqari). Hozir: {data.historyDays} kun.
          </p>
        );
      }
      const { summary } = data;
      const rows = [
        ...data.history,
        ...data.forecast.map((d: any) => ({ ...d, range: d.low == null ? undefined : [d.predicted - d.low, d.high - d.predicted] })),
      ];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <Stat label="Keyingi 7 kun (taxmin)" note={<Change pct={summary.growthPct} />}><Money value={summary.totalPredicted} size={1.125} /></Stat>
            <Stat label="Kunlik o'rtacha (oxirgi 28 kun)"><Money value={summary.avgDaily} size={1.125} /></Stat>
            <Stat label="Yo'nalish">{summary.trend === "up" ? "O'sish" : summary.trend === "down" ? "Pasayish" : "Barqaror"}</Stat>
          </div>
          <Section title="Oxirgi 14 kun va keyingi 7 kun">
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => day(v, { day: "2-digit", month: "2-digit" })} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={short} width={70} domain={[0, Math.max(...rows.map((r: any) => r.high ?? r.predicted ?? r.actual))]} />
                <Tooltip
                  contentStyle={{ background: "var(--card)", border: "1px solid var(--border)" }}
                  labelFormatter={(v: string) => day(v, { day: "2-digit", month: "2-digit", year: "numeric" })}
                  formatter={(v: number, name: string, p: any) => [
                    name === "Prognoz" && p.payload.low != null ? `${sum(v)} (${short(p.payload.low)} – ${short(p.payload.high)})` : sum(v), name,
                  ]}
                />
                <Legend />
                <Bar stackId="day" isAnimationActive={false} dataKey="actual" name="Haqiqiy savdo" fill="#64748b" maxBarSize={24} radius={[4, 4, 0, 0]} />
                <Bar stackId="day" isAnimationActive={false} dataKey="predicted" name="Prognoz" fill="hsl(var(--primary))" maxBarSize={24} radius={[4, 4, 0, 0]}>
                  <ErrorBar dataKey="range" width={4} stroke="#94a3b8" />
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
            <div className="mt-3 space-y-1">
              <ModelNote model={data.model} target="kunlik tushumda" />
              {data.forecast[0].low != null && (
                <p className="text-xs text-muted-foreground">Ustundagi chiziq: 10 kundan taxminan 8 tasida haqiqiy savdo shu oraliqqa tushadi.</p>
              )}
            </div>
          </Section>
        </div>
      );
    }}</View>
  );
}

function Goods({ rows }: { rows: any[] }) {
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.name}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="font-medium truncate">{r.name} <span className="text-muted-foreground font-normal">{num(r.quantity)} {r.unit}</span></span>
            <span className="shrink-0">{sum(r.revenue)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted mt-1 overflow-hidden">
            <div className="h-full bg-primary" style={{ width: `${(r.revenue / max) * 100}%` }} />
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Tushumning {num(Number(r.sharePct.toFixed(1)))}% · {r.costKnown ? `foyda ${sum(r.profit)}` : "tan narxi yozilmagan"}
          </p>
        </div>
      ))}
    </div>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="text-sm flex items-start gap-2 rounded-lg border border-amber-500/40 px-3 py-2">
      <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" /><span>{children}</span>
    </p>
  );
}

function Report({ venueId }: { venueId: number }) {
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly" | "yearly">("daily");
  // Davr ichidagi istalgan kun; null — joriy davr
  const [on, setOn] = useState<string | null>(null);
  const query = `period=${period}${on ? `&on=${on}` : ""}`;
  const state = useAi(venueId, `smart-report?${query}`);
  const beforePast = { daily: "undan oldingi kunga nisbatan", weekly: "undan oldingi haftaga nisbatan", monthly: "undan oldingi oyga nisbatan", yearly: "undan oldingi yilga nisbatan" }[period];
  const before = { daily: "kechagi shu vaqtga nisbatan", weekly: "o'tgan haftaning shu vaqtiga nisbatan", monthly: "o'tgan oyning shu vaqtiga nisbatan", yearly: "o'tgan yilning shu vaqtiga nisbatan" }[period];
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(["daily", "weekly", "monthly", "yearly"] as const).map((p) => (
          <Button key={p} size="sm" variant={period === p ? "default" : "outline"} onClick={() => { setPeriod(p); setOn(null); }}>
            {p === "daily" ? "Kunlik" : p === "weekly" ? "Haftalik" : p === "monthly" ? "Oylik" : "Yillik"}
          </Button>
        ))}
      </div>
      <View state={state}>{(data) => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Oldingi davr" onClick={() => setOn(shift(data.period.from, -1))}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="text-sm font-semibold min-w-28 text-center">{periodLabel(period, data.period)}</span>
            <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Keyingi davr" disabled={data.period.current} onClick={() => setOn(shift(data.period.to, 1))}><ChevronRight className="h-4 w-4" /></Button>
            <Input type="date" aria-label="Sanani tanlash" className="h-9 w-40" key={on ?? data.period.to} defaultValue={on ?? data.period.to} min="2000-01-01" max={new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tashkent" })}
              onChange={(e) => e.target.value && e.target.validity.valid && setOn(e.target.value)} />
            {data.period.current ? <span className="text-xs text-muted-foreground">davr hali tugamagan</span>
              : <Button size="sm" variant="ghost" onClick={() => setOn(null)}>Joriy davrga qaytish</Button>}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Jami savdo" note={<Change pct={data.change.revenuePct} />}><Money value={data.metrics.exact.totalRevenue} size={1.125} /></Stat>
            <Stat label="Sotuvlar soni" note={<Change pct={data.change.ordersPct} />}>{data.metrics.totalOrders}</Stat>
            <Stat label="O'rtacha chek"><Money value={data.metrics.exact.avgCheck} size={1.125} /></Stat>
            <Stat label="Foyda (xarajatlarsiz)" note={<Change pct={data.change.profitPct} />}>
              <Money value={data.metrics.exact.profit} size={1.125} className={data.metrics.profit < 0 ? "text-red-500" : "text-green-500"} />
            </Stat>
          </div>
          <p className="text-xs text-muted-foreground">Foizlar {data.period.current ? before : beforePast}.</p>
          {data.unknownCost.length > 0 && (
            <Warning>Tan narxi yozilmagan: {data.unknownCost.slice(0, 10).join(", ")}{data.unknownCost.length > 10 && ` va yana ${data.unknownCost.length - 10} ta`}. Shu sababli foyda haqiqatdan ko'p ko'rinadi.</Warning>
          )}
          {data.lossProducts.length > 0 && (
            <Warning>Zarariga sotilgan: {data.lossProducts.map((p: any) => `${p.name} (${sum(p.profit)})`).join(", ")}.</Warning>
          )}
          <AdviceCard venueId={venueId} period={period} on={data.period.current ? undefined : data.period.to} />
          {data.months.length > 0 && (
            <Section title="Oylar kesimida">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left py-2 font-medium">Oy</th>
                  <th className="text-right py-2 font-medium">Tushum</th>
                  <th className="text-right py-2 font-medium">Foyda</th>
                  <th className="text-right py-2 font-medium">Sotuvlar</th>
                </tr></thead>
                <tbody>
                  {data.months.map((m: any) => (
                    <tr key={m.month} className="border-b border-border/50">
                      <td className="py-2">{m.month.split("-").reverse().join(".")}</td>
                      <td className="py-2 text-right">{sum(m.revenue)}</td>
                      <td className="py-2 text-right">{sum(m.profit)}</td>
                      <td className="py-2 text-right text-muted-foreground">{m.orders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}
          {data.topProducts.length > 0 && <Section title="Eng ko'p sotilgan"><Goods rows={data.topProducts} /></Section>}
          {data.slowProducts.length > 0 && <Section title="Sust sotilgan"><Goods rows={data.slowProducts} /></Section>}
          {data.unsoldProducts.length > 0 && <Section title="30 kunda bir marta ham sotilmagan"><p className="text-sm">{data.unsoldProducts.join(", ")}</p></Section>}
        </div>
      )}</View>
    </div>
  );
}

const PRIORITY = { yuqori: ["Birinchi", "destructive"], orta: ["Keyin", "default"], past: ["Shoshilmang", "secondary"] } as const;

function AdviceCard({ venueId, period, on }: { venueId: number; period: string; on?: string }) {
  // "inventory" — ombor bo'limidagi xarid rejasi
  const purchase = period === "inventory";
  const [state, setState] = useState<{ url: string; advice?: Advice; error?: string; busy?: boolean }>({ url: "" });
  const url = `/api/venues/${venueId}/ai/advice?period=${period}${on ? `&on=${on}` : ""}`;

  const send = useCallback((method: "GET" | "POST") => {
    setState((s) => (s.url === url ? { ...s, error: undefined, busy: method === "POST" } : { url, busy: method === "POST" }));
    apiFetch<Advice>(url, { method })
      .then((advice) => setState((s) => (s.url === url ? { url, advice } : s)))
      .catch((e) => setState((s) => (s.url === url ? { ...s, error: e.message, busy: false } : s)));
  }, [url]);
  useEffect(() => send("GET"), [send]);

  const { advice, error, busy } = state.url === url ? state : { advice: undefined, error: undefined, busy: false };
  const report = advice?.report;
  return (
    <Section title={<><Sparkles className="h-4 w-4 text-primary" /> {purchase ? "AI xarid rejasi" : "AI hisobot"}</>}>
      <div className="space-y-4">
        {report ? (
          <>
            {report.summary && <p className="text-sm whitespace-pre-wrap">{report.summary}</p>}
            {report.findings.length > 0 && (
              <ul className="space-y-2">
                {report.findings.map((f, i) => {
                  const Icon = f.kind === "yaxshi" ? CheckCircle2 : f.kind === "muammo" ? AlertTriangle : Info;
                  return (
                    <li key={i} className="flex gap-2 text-sm">
                      <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${f.kind === "yaxshi" ? "text-green-500" : f.kind === "muammo" ? "text-amber-500" : "text-muted-foreground"}`} />
                      <span><b>{f.title}.</b> {f.detail}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {report.actions.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold">Nima qilish kerak</p>
                {report.actions.map((a, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-background">
                    <Badge variant={PRIORITY[a.priority][1]} className="text-[10px] shrink-0 mt-0.5">{PRIORITY[a.priority][0]}</Badge>
                    <div><p className="text-sm font-medium">{a.title}</p><p className="text-xs text-muted-foreground mt-0.5">{a.reason}</p></div>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {new Date(report.createdAt).toLocaleString("ru-RU")} da AI yozgan. {report.model && "Raqamlari bazadagi bilan solishtirilgan. "}Xulosa va maslahatlar xato bo'lishi mumkin.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {advice && !advice.configured ? "AI hali ulanmagan: serverga Gemini kaliti o'rnatilmagan."
              : purchase ? "Sun'iy intellekt omborni tahlil qilib, nimani birinchi sotib olish kerakligini yozib beradi."
              : "Sun'iy intellekt shu davr raqamlarini o'qib, xulosa va maslahat yozib beradi."}
          </p>
        )}
        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {advice?.configured && (!report || report.canRefresh) && (
            <Button size="sm" onClick={() => send("POST")} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
              {busy ? "Yozilmoqda..." : report ? "Yangilash" : purchase ? "Xarid rejasi tuzish" : "Hisobot yozdirish"}
            </Button>
          )}
          <PdfButton venueId={venueId} period={period} on={on} advice={report ?? undefined} />
        </div>
      </div>
    </Section>
  );
}

function PdfButton({ venueId, period, on, advice }: { venueId: number; period: string; on?: string; advice?: AdviceReport }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const print = async () => {
    setBusy(true);
    try {
      // Sahifadagi eski nusxa emas, hozirgi raqamlar
      const venue = user?.venueName ?? "Hisobot";
      const load = (path: string) => apiFetch<any>(`/api/venues/${venueId}/ai/${path}`).then((r) => r.data);
      if (period === "inventory") {
        printPurchaseList(venue, await load("inventory-ai"), advice);
      } else if (on) {
        // O'tgan davrga bugungi ombor va prognoz qo'shilmaydi
        printReport(venue, period, await load(`smart-report?period=${period}&on=${on}`), null, null, advice);
      } else {
        const [report, stock, sales] = await Promise.all([load(`smart-report?period=${period}`), load("inventory-ai"), load("sales-forecast")]);
        printReport(venue, period, report, stock, sales, advice);
      }
    } catch (e: any) {
      toast({ title: "Xato", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button size="sm" variant="outline" onClick={print} disabled={busy}><FileDown className="h-4 w-4 mr-1" /> PDF yuklab olish</Button>
  );
}

function Demand({ venueId, restaurant }: { venueId: number; restaurant?: boolean }) {
  return (
    <View state={useAi(venueId, "demand-prediction")}>{(data) => data.predictions.length === 0 ? (
      <p className="text-muted-foreground text-center py-8">Hali sotuv yo'q, talabni hisoblab bo'lmaydi</p>
    ) : (
      <Section title="Keyingi 7 kunlik talab">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-xs text-muted-foreground">
              <th className="text-left py-2 font-medium">Mahsulot</th>
              <th className="text-right py-2 font-medium">{restaurant ? "Hozir chiqadi" : "Qoldi"}</th>
              <th className="text-right py-2 font-medium">Kuniga</th>
              <th className="text-right py-2 font-medium">7 kunda kerak</th>
              <th className="text-right py-2 font-medium">Yetadi</th>
            </tr></thead>
            <tbody>
              {data.predictions.map((p: any, i: number) => (
                <tr key={i} className="border-b border-border/50">
                  <td className="py-2">{p.productName}</td>
                  <td className="py-2 text-right text-muted-foreground">{p.currentStock == null ? "—" : `${num(p.currentStock)} ${p.unit}`}</td>
                  <td className="py-2 text-right text-muted-foreground">{num(p.avgDaily)}</td>
                  <td className="py-2 text-right font-medium">{num(p.predictedDemand)} {p.unit}</td>
                  <td className={`py-2 text-right ${p.daysUntilStockout != null && p.daysUntilStockout < 7 ? "text-amber-500 font-medium" : "text-muted-foreground"}`}>
                    {p.daysUntilStockout == null ? "—" : p.currentStock <= 0 ? "tugagan" : p.daysUntilStockout < 1 ? "bugun tugaydi" : `${p.daysUntilStockout} kun`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3"><ModelNote model={data.model} target="14 kunlik talabda" /></div>
      </Section>
    )}</View>
  );
}

const URGENCY: Record<string, [string, "destructive" | "default" | "secondary" | "outline"]> = {
  today: ["Bugun", "destructive"], week: ["Shu hafta", "default"], later: ["Keyinroq", "secondary"], decide: ["O'zingiz hal qiling", "outline"],
};

function Inventory({ venueId, restaurant }: { venueId: number; restaurant?: boolean }) {
  return (
    <View state={useAi(venueId, "inventory-ai")}>{(data) => (
      <div className="space-y-4">
        {data.orderSuggestions.length > 0 ? (
          <Section title={`Xarid ro'yxati (${data.orderSuggestions.length})`}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left py-2 font-medium">Mahsulot</th>
                  <th className="text-left py-2 font-medium">Qachon</th>
                  <th className="text-right py-2 font-medium">Qoldi</th>
                  <th className="text-right py-2 font-medium">Olish kerak</th>
                  <th className="text-left py-2 pl-3 font-medium">Ta'minotchi</th>
                  <th className="text-right py-2 font-medium">Taxminiy summa</th>
                </tr></thead>
                <tbody>
                  {data.orderSuggestions.map((s: any, i: number) => (
                    <tr key={i} className="border-b border-border/50">
                      <td className="py-2">{s.itemName}</td>
                      <td className="py-2"><Badge variant={URGENCY[s.urgency][1]} className="text-[10px]">{URGENCY[s.urgency][0]}</Badge></td>
                      <td className="py-2 text-right text-muted-foreground">
                        {num(s.currentQty)} {s.unit}
                        {s.expiredQty > 0 && <div className="text-xs text-red-500">{num(s.expiredQty)} muddati o'tgan</div>}
                        {s.incomingQty > 0 && <div className="text-xs">yana {num(s.incomingQty)} yo'lda</div>}
                      </td>
                      <td className="py-2 text-right font-medium text-primary">{s.suggestedQty == null ? "—" : `${num(s.suggestedQty)} ${s.unit}`}</td>
                      <td className="py-2 pl-3 text-muted-foreground">{s.supplier ?? "—"}</td>
                      <td className="py-2 text-right text-muted-foreground">{s.estimatedCost == null ? "—" : sum(s.estimatedCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-sm font-bold text-right mt-3">Jami taxminan: {sum(data.orderTotal)}</p>
            <div className="mt-3 space-y-1">
              <p className="text-xs text-muted-foreground">
                Miqdor {data.coverDays} kunlik talab va kichik zaxiraga hisoblangan{restaurant ? "" : ", yo'ldagi buyurtmalar ayirilgan"}. Sotuv tarixi yo'q tovarga miqdor hisoblanmaydi.
              </p>
              <ModelNote model={data.model} target="14 kunlik talabda" />
            </div>
          </Section>
        ) : <p className="text-muted-foreground text-center py-6">Hozircha sotib olish kerak bo'lgan mahsulot yo'q</p>}

        {data.expiring.length > 0 && (
          <Section title={`Muddati yaqin yoki o'tgan (${data.expiring.length})`}>
            <div className="space-y-2">
              {data.expiring.map((e: any, i: number) => (
                <div key={i} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-background">
                  <div>
                    <p className="text-sm font-medium">{e.itemName}</p>
                    <p className="text-xs text-muted-foreground">
                      {num(e.currentQty)} {e.unit} · {day(e.expiryDate, { day: "2-digit", month: "2-digit", year: "numeric" })} gacha
                      {e.daysLeft >= 0 && e.atRiskQty > 0 && ` · ${num(e.atRiskQty)} ${e.unit} sotilib ulgurmasligi mumkin`}
                    </p>
                  </div>
                  <Badge variant={e.daysLeft < 0 ? "destructive" : "secondary"} className="text-[10px] shrink-0">
                    {e.daysLeft < 0 ? "Muddati o'tgan" : e.daysLeft === 0 ? "Bugun oxirgi kun" : `${e.daysLeft} kun qoldi`}
                  </Badge>
                </div>
              ))}
            </div>
          </Section>
        )}
        <AdviceCard venueId={venueId} period="inventory" />
      </div>
    )}</View>
  );
}

function Recipes({ venueId }: { venueId: number }) {
  return (
    <View state={useAi(venueId, "recipe-suggestions")}>{(data) => data.suggestions.length === 0 ? (
      <p className="text-muted-foreground text-center py-8">Retsept kiritilmagan. Mahsulotga retsept qo'shsangiz, porsiya va tannarx shu yerda chiqadi.</p>
    ) : (
      <div className="space-y-3">
        {data.suggestions.map((r: any, i: number) => (
          <Card key={i}><CardContent className="p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">{r.name}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Hozir {num(r.maxPortions)} porsiya chiqadi · 7 kunlik talab {num(r.weekDemand)}
                </p>
              </div>
              <div className="text-right text-xs text-muted-foreground shrink-0">
                {r.costPerServing == null ? "Tannarx: masalliq narxi yozilmagan" : <>Tannarx {sum(r.costPerServing)}<br />Foyda ulushi {num(Number((r.profitMargin ?? 0).toFixed(1)))}%</>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {r.ingredients.map((g: any, j: number) => (
                <Badge key={j} variant={g.sufficient ? "secondary" : "destructive"} className="text-[10px]">
                  {g.name}: {num(g.quantity)} {g.unit} (bor: {num(g.available)})
                </Badge>
              ))}
            </div>
            {r.maxPortions < r.weekDemand && (
              <p className="mt-2 text-xs text-amber-500 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Masalliq 7 kunlik talabga yetmaydi</p>
            )}
          </CardContent></Card>
        ))}
      </div>
    )}</View>
  );
}

const TABS: { key: Tab; label: string; icon: any; note: string; restaurant?: boolean }[] = [
  { key: "dashboard", label: "Umumiy", icon: Brain, note: "Bugungi holat bir qarashda. Foydasi: muammoni kech qolmasdan ko'rasiz." },
  { key: "forecast", label: "Savdo prognozi", icon: TrendingUp, note: "Keyingi 7 kunlik taxminiy tushum. Foydasi: xaridga qancha pul kerakligini oldindan rejalaysiz." },
  { key: "report", label: "Aqlli hisobot", icon: BarChart3, note: "Tushum, foyda va AI xulosasi. Foydasi: nima pul keltirayotganini va nima qilish kerakligini bilasiz." },
  { key: "demand", label: "Talab tahlili", icon: ShoppingCart, note: "Mahsulot qancha sotiladi va necha kunga yetadi. Foydasi: tovar tugab, xaridorni yo'qotmaysiz." },
  { key: "inventory", label: "Ombor AI", icon: Package, note: "Nimani, qachon va qancha olish kerak. Foydasi: isrof kamayadi, pul ortiqcha tovarda qotmaydi." },
  { key: "recipe", label: "Retsept", icon: ChefHat, restaurant: true, note: "Ombordagi masalliqdan nechta porsiya chiqadi va tannarxi. Foydasi: taom menyuda bo'lib, masalliq tugab qolmaydi." },
];

export default function AiAnalytics({ restaurant }: { restaurant?: boolean }) {
  const { user } = useAuth();
  const venueId = user?.venueId ?? 0;
  const [tab, setTab] = useState<Tab>("dashboard");

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2"><Brain className="h-6 w-6 text-primary" /> AI Analytics</h1>
        <p className="text-muted-foreground text-sm mt-1">Prognozni model hisoblaydi, hisobotni sun'iy intellekt yozadi</p>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {TABS.filter((t) => restaurant || !t.restaurant).map(({ key, label, icon: Icon }) => (
          <Button key={key} size="sm" variant={tab === key ? "default" : "ghost"} onClick={() => setTab(key)} className="shrink-0 gap-1.5">
            <Icon className="h-3.5 w-3.5" /> {label}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground rounded-lg border border-border bg-card px-3 py-2">{TABS.find((t) => t.key === tab)?.note}</p>
      {tab === "dashboard" && <Dashboard venueId={venueId} />}
      {tab === "forecast" && <Forecast venueId={venueId} />}
      {tab === "report" && <Report venueId={venueId} />}
      {tab === "demand" && <Demand venueId={venueId} restaurant={restaurant} />}
      {tab === "inventory" && <Inventory venueId={venueId} restaurant={restaurant} />}
      {tab === "recipe" && <Recipes venueId={venueId} />}
    </div>
  );
}

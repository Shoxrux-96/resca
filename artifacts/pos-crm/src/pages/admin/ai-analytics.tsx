import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell,
} from "recharts";
import {
  Brain, TrendingUp, BarChart3, Package, ChefHat, AlertTriangle,
  Loader2, Lock, ArrowUpRight, ArrowDownRight,
} from "lucide-react";

function fmt(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + " mln";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + " ming";
  return n.toFixed(0);
}
function fmtFull(n: number) {
  return new Intl.NumberFormat("uz-UZ").format(Math.round(n)) + " so'm";
}

const COLORS = ["#fa6705", "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4"];

type Tab = "dashboard" | "forecast" | "report" | "demand" | "inventory" | "recipe";

function useAiApi<T>(venueId: number, endpoint: string, enabled: boolean) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!venueId || !enabled) return;
    setLoading(true);
    setError(null);
    try {
      const stored = localStorage.getItem("restoCrm_auth");
      const token = stored ? JSON.parse(stored).token : null;
      const res = await fetch(`/api/venues/${venueId}/ai/${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 403) {
        const body = await res.json();
        setError(body.detail || "AI funksiyalarga ruxsat yo'q");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData(json.data ?? json);
    } catch (e: any) {
      setError(e.message || "Xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  }, [venueId, endpoint, enabled]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { data, loading, error, refetch: fetchData };
}

function LockedCard() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Lock className="h-12 w-12 text-muted-foreground mb-4" />
      <h3 className="text-lg font-semibold text-foreground mb-2">AI funksiyalar cheklangan</h3>
      <p className="text-muted-foreground text-sm max-w-md">
        AI tahlil funksiyalardan foydalanish uchun Premium tarif rejaga o'ting yoki sinov muddatini faollashtiring.
      </p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-8 w-8 animate-spin text-[#fa6705]" />
      <span className="ml-3 text-muted-foreground">AI tahlil qilinmoqda...</span>
    </div>
  );
}

function DashboardTab({ venueId }: { venueId: number }) {
  const { data, loading, error } = useAiApi<any>(venueId, "dashboard", true);
  if (loading) return <LoadingState />;
  if (error) return <LockedCard />;
  if (!data) return null;

  const features = data.features || {};
  const stats = data.stats || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Bugungi savdo</p>
            <p className="text-lg font-bold text-foreground">{fmtFull(stats.todaySales ?? 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Haftalik o'sish</p>
            <p className="text-lg font-bold text-foreground flex items-center gap-1">
              {(stats.weeklyGrowth ?? 0) >= 0
                ? <ArrowUpRight className="h-4 w-4 text-green-500" />
                : <ArrowDownRight className="h-4 w-4 text-red-500" />}
              {Math.abs(stats.weeklyGrowth ?? 0).toFixed(1)}%
            </p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Mahsulotlar</p>
            <p className="text-lg font-bold text-foreground">{stats.totalProducts ?? 0}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Ombor ogohlantirishlar</p>
            <p className="text-lg font-bold text-orange-500">{stats.lowStockCount ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-muted-foreground">AI funksiyalar holati</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { key: "salesForecast", label: "Savdo prognozi", icon: TrendingUp },
              { key: "smartReport", label: "Aqlli hisobot", icon: BarChart3 },
              { key: "demandPrediction", label: "Talab tahlili", icon: Brain },
              { key: "inventoryAi", label: "Ombor AI", icon: Package },
              { key: "recipeAi", label: "Retsept AI", icon: ChefHat },
            ].map(({ key, label, icon: Icon }) => (
              <div key={key} className="flex items-center gap-2 p-2 rounded-lg bg-background">
                <Icon className="h-4 w-4 text-[#fa6705]" />
                <span className="text-xs text-foreground">{label}</span>
                <Badge variant={features[key] ? "default" : "secondary"} className="ml-auto text-[10px]">
                  {features[key] ? "Faol" : "O'chiq"}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ForecastTab({ venueId }: { venueId: number }) {
  const { data, loading, error } = useAiApi<any>(venueId, "sales-forecast", true);
  if (loading) return <LoadingState />;
  if (error) return <LockedCard />;
  if (!data) return null;

  const forecast = data.forecast || [];
  const summary = data.summary || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Prognoz umumiy (7 kun)</p>
            <p className="text-lg font-bold text-foreground">{fmtFull(summary.totalPredicted ?? 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">O'rtacha kunlik</p>
            <p className="text-lg font-bold text-foreground">{fmtFull(summary.avgDaily ?? 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Trend</p>
            <p className="text-lg font-bold text-foreground flex items-center gap-1">
              {(summary.trend ?? "stable") === "up"
                ? <><ArrowUpRight className="h-4 w-4 text-green-500" /> O'sish</>
                : (summary.trend ?? "stable") === "down"
                ? <><ArrowDownRight className="h-4 w-4 text-red-500" /> Pasayish</>
                : "Barqaror"}
            </p>
          </CardContent>
        </Card>
      </div>

      {forecast.length > 0 && (
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">7 kunlik savdo prognozi</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={forecast}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
                  tickFormatter={(v: string) => new Date(v).toLocaleDateString("uz-UZ", { weekday: "short" })} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} tickFormatter={(v: number) => fmt(v)} />
                <Tooltip formatter={(v: number) => fmtFull(v)} labelFormatter={(v: string) =>
                  new Date(v).toLocaleDateString("uz-UZ", { weekday: "long", day: "numeric", month: "long" })} />
                <Bar dataKey="predicted" fill="#fa6705" radius={[4, 4, 0, 0]} name="Prognoz" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ReportTab({ venueId }: { venueId: number }) {
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly">("daily");
  const { data, loading, error } = useAiApi<any>(venueId, `smart-report?period=${period}`, true);
  if (loading) return <LoadingState />;
  if (error) return <LockedCard />;
  if (!data) return null;

  const insights = data.insights || [];
  const metrics = data.metrics || {};
  const topProducts = data.topProducts || [];

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        {(["daily", "weekly", "monthly"] as const).map((p) => (
          <Button key={p} size="sm" variant={period === p ? "default" : "outline"}
            onClick={() => setPeriod(p)}
            className={period === p ? "bg-[#fa6705] hover:bg-[#e05a00] text-white" : ""}>
            {p === "daily" ? "Kunlik" : p === "weekly" ? "Haftalik" : "Oylik"}
          </Button>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Jami savdo</p>
            <p className="text-lg font-bold text-foreground">{fmtFull(metrics.totalRevenue ?? 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Buyurtmalar</p>
            <p className="text-lg font-bold text-foreground">{metrics.totalOrders ?? 0}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">O'rtacha chek</p>
            <p className="text-lg font-bold text-foreground">{fmtFull(metrics.avgCheck ?? 0)}</p>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Foyda</p>
            <p className="text-lg font-bold text-green-500">{fmtFull(metrics.profit ?? 0)}</p>
          </CardContent>
        </Card>
      </div>

      {topProducts.length > 0 && (
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Top mahsulotlar</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={topProducts} dataKey="revenue" nameKey="name" cx="50%" cy="50%"
                  outerRadius={90} label={({ name, percent }: any) => `${name} ${(percent * 100).toFixed(0)}%`}>
                  {topProducts.map((_: any, i: number) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => fmtFull(v)} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {insights.length > 0 && (
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">AI tavsiyalar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {insights.map((insight: any, i: number) => (
              <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-background">
                <Brain className="h-4 w-4 text-[#fa6705] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-foreground">{insight.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{insight.description}</p>
                </div>
                {insight.type && (
                  <Badge variant={insight.type === "warning" ? "destructive" : "secondary"} className="ml-auto text-[10px] shrink-0">
                    {insight.type === "warning" ? "Ogohlantirish" : insight.type === "success" ? "Yaxshi" : "Ma'lumot"}
                  </Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DemandTab({ venueId }: { venueId: number }) {
  const { data, loading, error } = useAiApi<any>(venueId, "demand-prediction", true);
  if (loading) return <LoadingState />;
  if (error) return <LockedCard />;
  if (!data) return null;

  const predictions = data.predictions || [];

  return (
    <div className="space-y-4">
      {predictions.length === 0 ? (
        <p className="text-muted-foreground text-center py-8">Talab tahlili uchun yetarli ma'lumot yo'q</p>
      ) : (
        <div className="space-y-3">
          {predictions.map((item: any, i: number) => (
            <Card key={i} className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">{item.productName}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Hozirgi: {item.currentStock} {item.unit} · Kunlik o'rtacha: {item.avgDaily?.toFixed(1)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-foreground">{item.predictedDemand?.toFixed(0)} {item.unit}</p>
                    <p className="text-xs text-muted-foreground">keyingi 7 kun</p>
                  </div>
                </div>
                {item.daysUntilStockout != null && item.daysUntilStockout < 7 && (
                  <div className="mt-2 flex items-center gap-2 text-orange-500">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span className="text-xs">{item.daysUntilStockout} kunda tugaydi</span>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function InventoryTab({ venueId }: { venueId: number }) {
  const { data, loading, error } = useAiApi<any>(venueId, "inventory-ai", true);
  if (loading) return <LoadingState />;
  if (error) return <LockedCard />;
  if (!data) return null;

  const alerts = data.alerts || [];
  const suggestions = data.orderSuggestions || [];

  return (
    <div className="space-y-6">
      {alerts.length > 0 && (
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-orange-500" />
              Ombor ogohlantirishlar ({alerts.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {alerts.map((alert: any, i: number) => (
              <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-background">
                <div>
                  <p className="text-sm font-medium text-foreground">{alert.itemName}</p>
                  <p className="text-xs text-muted-foreground">
                    Qoldi: {alert.currentQty} {alert.unit} · Min: {alert.minQty}
                  </p>
                </div>
                <Badge variant="destructive" className="text-[10px]">Kam</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {suggestions.length > 0 && (
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Buyurtma takliflari</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-2 text-xs text-muted-foreground font-medium">Mahsulot</th>
                    <th className="text-right py-2 text-xs text-muted-foreground font-medium">Qoldi</th>
                    <th className="text-right py-2 text-xs text-muted-foreground font-medium">Buyurtma</th>
                    <th className="text-right py-2 text-xs text-muted-foreground font-medium">Taxminiy narx</th>
                  </tr>
                </thead>
                <tbody>
                  {suggestions.map((s: any, i: number) => (
                    <tr key={i} className="border-b border-border/50">
                      <td className="py-2 text-foreground">{s.itemName}</td>
                      <td className="py-2 text-right text-muted-foreground">{s.currentQty} {s.unit}</td>
                      <td className="py-2 text-right font-medium text-[#fa6705]">{s.suggestedQty} {s.unit}</td>
                      <td className="py-2 text-right text-muted-foreground">{fmtFull(s.estimatedCost ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {alerts.length === 0 && suggestions.length === 0 && (
        <p className="text-muted-foreground text-center py-8">Ombor holati yaxshi, ogohlantirish yo'q</p>
      )}
    </div>
  );
}

function RecipeTab({ venueId }: { venueId: number }) {
  const { data, loading, error } = useAiApi<any>(venueId, "recipe-suggestions", true);
  if (loading) return <LoadingState />;
  if (error) return <LockedCard />;
  if (!data) return null;

  const recipes = data.suggestions || [];

  return (
    <div className="space-y-4">
      {recipes.length === 0 ? (
        <p className="text-muted-foreground text-center py-8">Retsept tahlili uchun ma'lumot yo'q</p>
      ) : (
        recipes.map((recipe: any, i: number) => (
          <Card key={i} className="bg-card border-border">
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">{recipe.name}</p>
                  <p className="text-xs text-muted-foreground mt-1">{recipe.description}</p>
                </div>
                {recipe.costPerServing != null && (
                  <div className="text-right shrink-0 ml-4">
                    <p className="text-sm font-bold text-foreground">{fmtFull(recipe.costPerServing)}</p>
                    <p className="text-[10px] text-muted-foreground">1 porsiya</p>
                  </div>
                )}
              </div>
              {recipe.ingredients && recipe.ingredients.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {recipe.ingredients.map((ing: any, j: number) => (
                    <Badge key={j} variant="secondary" className="text-[10px]">
                      {ing.name}: {ing.quantity} {ing.unit}
                    </Badge>
                  ))}
                </div>
              )}
              {recipe.profitMargin != null && (
                <div className="mt-2 text-xs text-muted-foreground">
                  Foyda: <span className="text-green-500 font-medium">{recipe.profitMargin.toFixed(0)}%</span>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

const TABS: { key: Tab; label: string; icon: any }[] = [
  { key: "dashboard", label: "Umumiy", icon: Brain },
  { key: "forecast", label: "Prognoz", icon: TrendingUp },
  { key: "report", label: "Hisobot", icon: BarChart3 },
  { key: "demand", label: "Talab", icon: Package },
  { key: "inventory", label: "Ombor AI", icon: AlertTriangle },
  { key: "recipe", label: "Retsept", icon: ChefHat },
];

export default function AiAnalytics() {
  const { user } = useAuth();
  const venueId = user?.venueId ?? 0;
  const [tab, setTab] = useState<Tab>("dashboard");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
          <Brain className="h-6 w-6 text-[#fa6705]" />
          AI Analytics
        </h1>
        <p className="text-muted-foreground text-sm mt-1">Sun'iy intellekt yordamida biznes tahlili</p>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map(({ key, label, icon: Icon }) => (
          <Button key={key} size="sm" variant={tab === key ? "default" : "ghost"}
            onClick={() => setTab(key)}
            className={`shrink-0 gap-1.5 ${tab === key ? "bg-[#fa6705] hover:bg-[#e05a00] text-white" : ""}`}>
            <Icon className="h-3.5 w-3.5" />
            {label}
          </Button>
        ))}
      </div>

      {tab === "dashboard" && <DashboardTab venueId={venueId} />}
      {tab === "forecast" && <ForecastTab venueId={venueId} />}
      {tab === "report" && <ReportTab venueId={venueId} />}
      {tab === "demand" && <DemandTab venueId={venueId} />}
      {tab === "inventory" && <InventoryTab venueId={venueId} />}
      {tab === "recipe" && <RecipeTab venueId={venueId} />}
    </div>
  );
}

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import {
  LayoutDashboard, Package, ShoppingCart, TrendingUp,
  AlertTriangle, Users, Warehouse,
} from "lucide-react";

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ").format(n) + " so'm";
}

function getToken(): string | null {
  try {
    const stored = localStorage.getItem("restoCrm_auth");
    if (stored) return JSON.parse(stored).token ?? null;
  } catch {}
  return null;
}

async function apiFetch<T>(url: string): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

type DashboardData = {
  todayRevenue: number;
  todayOrderCount: number;
  totalDebt: number;
  unpaidDebtCount: number;
  topProducts: { productId: number; productName: string; totalSold: number; revenue: number }[];
  recentOrders: any[];
};

type InventoryAlert = {
  id: number;
  name: string;
  unit: string;
  quantity: number;
  minQuantity: number;
};

export default function RetailDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [alerts, setAlerts] = useState<InventoryAlert[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const venueId = user?.venueId;
    if (!venueId) return;
    Promise.all([
      apiFetch<DashboardData>(`/api/venues/${venueId}/dashboard`).catch(() => null),
      apiFetch<InventoryAlert[]>("/api/retail/inventory/alerts").catch(() => []),
    ]).then(([d, a]) => {
      if (d) setData(d);
      setAlerts(a as InventoryAlert[]);
    }).finally(() => setLoading(false));
  }, [user?.venueId]);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <LayoutDashboard className="h-6 w-6" />
        Do'kon Boshqaruvi
      </h1>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
              <ShoppingCart className="h-4 w-4" /> Bugungi sotuv
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{fmt(data?.todayRevenue ?? 0)}</div>
            <p className="text-xs text-muted-foreground">{data?.todayOrderCount ?? 0} ta buyurtma</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
              <TrendingUp className="h-4 w-4" /> Qarzlar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-500">{fmt(data?.totalDebt ?? 0)}</div>
            <p className="text-xs text-muted-foreground">{data?.unpaidDebtCount ?? 0} ta to'lanmagan</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
              <AlertTriangle className="h-4 w-4" /> Kam qolgan
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-500">{alerts.length}</div>
            <p className="text-xs text-muted-foreground">ta mahsulot</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
              <Package className="h-4 w-4" /> Top mahsulotlar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data?.topProducts?.length ?? 0}</div>
            <p className="text-xs text-muted-foreground">ta eng ko'p sotilgan</p>
          </CardContent>
        </Card>
      </div>

      {alerts.length > 0 && (
        <Card className="border-orange-500/50">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2 text-orange-500">
              <AlertTriangle className="h-5 w-5" />
              Kam qolgan mahsulotlar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {alerts.map(a => (
                <div key={a.id} className="flex justify-between items-center p-2 rounded bg-orange-500/10">
                  <span className="font-medium">{a.name}</span>
                  <span className="text-sm">
                    <span className="text-red-500 font-bold">{a.quantity}</span> / {a.minQuantity} {a.unit}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {data?.topProducts && data.topProducts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Package className="h-5 w-5" />
              Eng ko'p sotilgan mahsulotlar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.topProducts.slice(0, 10).map((p, i) => (
                <div key={p.productId} className="flex justify-between items-center p-2 rounded bg-muted/50">
                  <span>
                    <span className="text-muted-foreground mr-2">#{i + 1}</span>
                    <span className="font-medium">{p.productName}</span>
                  </span>
                  <span className="text-sm">
                    {p.totalSold} dona — {fmt(p.revenue)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import {
  BarChart3, TrendingUp, TrendingDown, Calendar,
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
  topProducts: { productName: string; totalSold: number; revenue: number }[];
};

export default function RetailReports() {
  const { user } = useAuth();
  const venueId = user?.venueId;
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split("T")[0];
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().split("T")[0]);

  useEffect(() => {
    if (!venueId) return;
    apiFetch<DashboardData>(`/api/venues/${venueId}/dashboard`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [venueId]);

  const topProducts = data?.topProducts ?? [];
  const { paginated: paginatedProducts, ...pag } = useTablePagination(topProducts);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <BarChart3 className="h-6 w-6" /> Hisobotlar
      </h1>

      <div className="flex gap-3 items-center">
        <Calendar className="h-4 w-4 text-muted-foreground" />
        <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-40" />
        <span>—</span>
        <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-40" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
              <TrendingUp className="h-4 w-4 text-green-500" /> Jami tushum
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{fmt(data?.todayRevenue ?? 0)}</div>
            <p className="text-sm text-muted-foreground">{data?.todayOrderCount ?? 0} ta sotuv</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
              <TrendingDown className="h-4 w-4 text-red-500" /> Qarzlar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-red-500">{fmt(data?.totalDebt ?? 0)}</div>
            <p className="text-sm text-muted-foreground">{data?.unpaidDebtCount ?? 0} ta to'lanmagan</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Eng ko'p sotilgan</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{data?.topProducts?.length ?? 0}</div>
            <p className="text-sm text-muted-foreground">ta top mahsulot</p>
          </CardContent>
        </Card>
      </div>

      {topProducts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Top mahsulotlar</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium">#</th>
                  <th className="text-left p-3 font-medium">Mahsulot</th>
                  <th className="text-right p-3 font-medium">Sotilgan</th>
                  <th className="text-right p-3 font-medium">Tushum</th>
                </tr>
              </thead>
              <tbody>
                {paginatedProducts.map((p, i) => (
                  <tr key={i} className="border-b">
                    <td className="p-3 text-muted-foreground">{(pag.page - 1) * pag.pageSize + i + 1}</td>
                    <td className="p-3 font-medium">{p.productName}</td>
                    <td className="p-3 text-right">{p.totalSold} dona</td>
                    <td className="p-3 text-right font-medium">{fmt(p.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination {...pag} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

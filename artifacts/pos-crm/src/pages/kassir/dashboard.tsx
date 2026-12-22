import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";
import {
  TrendingUp, ShoppingBag, AlertCircle, Receipt,
  MonitorSmartphone, Wallet, Clock, ArrowRight,
  Package, Warehouse, CreditCard,
} from "lucide-react";

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 0 }).format(n) + " so'm";
}

function timeAgo(dateStr: string) {
  const d = new Date(dateStr);
  const now = Date.now();
  const diff = now - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Hozir";
  if (mins < 60) return `${mins} daq oldin`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} soat oldin`;
  return d.toLocaleDateString("uz-UZ");
}

type RecentOrder = {
  id: number;
  customerName: string | null;
  totalAmount: number;
  paymentType: string;
  status: string;
  createdAt: string;
};

type SummaryData = {
  todayRevenue: number;
  todayOrderCount: number;
  totalDebt: number;
  unpaidDebtCount: number;
  topProducts: { productId: number; productName: string; totalSold: number; revenue: number }[];
  recentOrders: RecentOrder[];
};

export default function KassirDashboard() {
  const { user, token } = useAuth();
  const [, navigate] = useLocation();
  const venueId = user?.venueId ?? 0;
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!venueId || !token) {
      setLoading(false);
      return;
    }
    fetch(`/api/venues/${venueId}/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [venueId, token]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        Yuklanmoqda...
      </div>
    );
  }

  const quickActions = [
    { label: "Kassa POS", icon: MonitorSmartphone, href: "/admin/pos", color: "text-[#fa6705]" },
    { label: "Qarz daftar", icon: Receipt, href: "/admin/debts", color: "text-red-400" },
    { label: "Xarajatlar", icon: Wallet, href: "/admin/expenses", color: "text-amber-400" },
    { label: "Mahsulotlar", icon: Package, href: "/admin/products", color: "text-blue-400" },
    { label: "Omborxona", icon: Warehouse, href: "/admin/inventory", color: "text-teal-400" },
    { label: "Daromad", icon: TrendingUp, href: "/admin/revenue", color: "text-green-400" },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-foreground">Kassa paneli</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Xush kelibsiz, {user?.name || user?.username} · {user?.venueName}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-1 px-3 sm:px-5 pt-3 sm:pt-5">
            <CardTitle className="text-[10px] sm:text-xs text-muted-foreground">Bugungi sotuv</CardTitle>
            <TrendingUp className="h-3.5 w-3.5 text-green-500" />
          </CardHeader>
          <CardContent className="px-3 sm:px-5 pb-3 sm:pb-5">
            <p className="text-base sm:text-xl font-bold text-green-400">
              {fmt(data?.todayRevenue ?? 0)}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-1 px-3 sm:px-5 pt-3 sm:pt-5">
            <CardTitle className="text-[10px] sm:text-xs text-muted-foreground">Bugungi buyurtma</CardTitle>
            <ShoppingBag className="h-3.5 w-3.5 text-blue-500" />
          </CardHeader>
          <CardContent className="px-3 sm:px-5 pb-3 sm:pb-5">
            <p className="text-base sm:text-xl font-bold text-foreground">
              {data?.todayOrderCount ?? 0} ta
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-1 px-3 sm:px-5 pt-3 sm:pt-5">
            <CardTitle className="text-[10px] sm:text-xs text-muted-foreground">Jami qarz</CardTitle>
            <AlertCircle className="h-3.5 w-3.5 text-red-500" />
          </CardHeader>
          <CardContent className="px-3 sm:px-5 pb-3 sm:pb-5">
            <p className="text-base sm:text-xl font-bold text-red-400">
              {fmt(data?.totalDebt ?? 0)}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-1 px-3 sm:px-5 pt-3 sm:pt-5">
            <CardTitle className="text-[10px] sm:text-xs text-muted-foreground">To'lanmagan</CardTitle>
            <CreditCard className="h-3.5 w-3.5 text-orange-500" />
          </CardHeader>
          <CardContent className="px-3 sm:px-5 pb-3 sm:pb-5">
            <p className="text-base sm:text-xl font-bold text-orange-400">
              {data?.unpaidDebtCount ?? 0} ta
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Tezkor havolalar</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {quickActions.map((action) => (
              <button
                key={action.href}
                onClick={() => navigate(action.href)}
                className="flex flex-col items-center gap-2 p-4 bg-card border border-border rounded-xl hover:border-[#fa6705]/50 transition-all group"
              >
                <action.icon className={`h-6 w-6 ${action.color} group-hover:scale-110 transition-transform`} />
                <span className="text-xs font-medium text-foreground">{action.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              So'nggi buyurtmalar
            </h2>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => navigate("/admin/pos")}
            >
              Hammasi <ArrowRight className="h-3 w-3 ml-1" />
            </Button>
          </div>
          <Card className="bg-card border-border">
            <CardContent className="p-0">
              {data?.recentOrders && data.recentOrders.length > 0 ? (
                <div className="divide-y divide-border">
                  {data.recentOrders.slice(0, 8).map((order) => (
                    <div key={order.id} className="flex items-center justify-between px-4 py-3">
                      <div>
                        <p className="text-sm text-foreground">
                          {order.customerName || "Naqd mijoz"}
                        </p>
                        <p className="text-xs text-muted-foreground">{timeAgo(order.createdAt)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium text-foreground">
                          {fmt(order.totalAmount)}
                        </p>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${
                            order.paymentType === "debt"
                              ? "bg-red-500/10 text-red-400"
                              : order.paymentType === "card"
                                ? "bg-blue-500/10 text-blue-400"
                                : "bg-green-500/10 text-green-400"
                          }`}
                        >
                          {order.paymentType === "debt"
                            ? "Qarz"
                            : order.paymentType === "card"
                              ? "Karta"
                              : "Naqd"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <ShoppingBag className="h-8 w-8 mb-2 opacity-30" />
                  <p className="text-sm">Bugun buyurtmalar yo'q</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {data?.topProducts && data.topProducts.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Eng ko'p sotilgan mahsulotlar</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {data.topProducts.slice(0, 6).map((product, i) => (
              <Card key={product.productId} className="bg-card border-border">
                <CardContent className="p-4 flex items-center gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#fa6705]/10 text-[#fa6705] text-sm font-bold shrink-0">
                    {i + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground truncate">
                      {product.productName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {product.totalSold} ta · {fmt(product.revenue)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

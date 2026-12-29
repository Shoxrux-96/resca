import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { useOnlineOrders } from "@/hooks/use-online-orders";
import { useVenueSettings } from "@/hooks/use-venue-settings";
import { useLogout } from "@workspace/api-client-react";
import { useWaitingOrders } from "@/pages/retail/orders-tabs";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { LanguageSelect } from "@/components/language-select";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { NotificationsBell } from "@/components/notifications-bell";
import {
  LayoutDashboard, Store, Users, MonitorSmartphone, Package,
  Receipt, LogOut, DoorOpen, BarChart3, Table2, Menu, X,
  ChefHat, Truck, Wallet, Warehouse, Settings2,
  TrendingDown, TrendingUp, UtensilsCrossed, Globe, ClipboardList,
  CreditCard, Building2, FileBarChart, User, Brain, ShoppingCart, ChevronRight,
} from "lucide-react";
import { roleName } from "@/lib/roles";
import { tr } from "@/lib/i18n";

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const [location] = useLocation();
  const logoutMutation = useLogout();
  const userRole = (user?.role as string) ?? "";
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { data: settings } = useVenueSettings();
  const orders = useWaitingOrders();
  const waiting = orders.supplier + orders.customer;
  const online = useOnlineOrders().orders.filter(o => o.status === "new").length; // kafeda hali qabul qilinmaganlari

  const ownerLinks = [
    { href: "/owner/dashboard", label: tr("Ko'rinish"), icon: LayoutDashboard, setting: undefined as string | undefined },
    { href: "/owner/venues", label: tr("Korxonalar"), icon: Store, setting: undefined },
    { href: "/owner/users", label: tr("Foydalanuvchilar"), icon: Users, setting: undefined },
    { href: "/owner/tariff", label: tr("Tarif reja"), icon: Building2, setting: undefined },
    { href: "/owner/payments", label: tr("To'lovlar"), icon: CreditCard, setting: undefined },
    { href: "/owner/reports", label: tr("Hisobot"), icon: FileBarChart, setting: undefined },
  ];

  useEffect(() => { setSidebarOpen(false); }, [location]);

  useEffect(() => {
    // Set generic title for protected pages based on current route
    const path = location.split("/")[1];
    const roleLabel: Record<string, string> = {
      owner: tr("Egasi paneli"),
      admin: tr("Admin paneli"),
      waiter: tr("Afitsiant paneli"),
      kassir: tr("Kassir paneli"),
      oshpaz: tr("Oshpaz paneli"),
      dastavkachi: tr("Kuryer paneli"),
      retail: tr("Do'kon paneli"),
      supplier: tr("Ta'minotchi kabineti"),
      profile: tr("Profil"),
    };
    document.title = tr("{0} — resca.uz", roleLabel[path] ?? tr("Panel"));
  }, [location]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSidebarOpen(false); };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  useThemeColors();

  const handleLogout = () => {
    logoutMutation.mutate(undefined, { onSuccess: () => logout() });
  };

  const adminLinks = [
    { href: "/admin/dashboard", label: tr("Boshqaruv"), icon: LayoutDashboard, setting: undefined as string | undefined },
    { href: "/admin/pos", label: tr("Kassa POS"), icon: MonitorSmartphone, setting: undefined },
    { href: "/admin/online-orders", label: tr("Onlayn buyurtmalar"), icon: Globe, setting: undefined },
    { href: "/dastavkachi/orders", label: tr("Yetkazish"), icon: Truck, setting: undefined },
    { href: "/admin/products", label: tr("Mahsulotlar"), icon: UtensilsCrossed, setting: undefined },
    { href: "/admin/inventory", label: tr("Omborxona"), icon: Warehouse, setting: undefined },
    { href: "/admin/rooms", label: tr("Xonalar & Stollar"), icon: DoorOpen, setting: "roomBookingEnabled" },
    { href: "/admin/debts", label: tr("Qarz Daftar"), icon: Receipt, setting: undefined },
    { href: "/admin/expenses", label: tr("Xarajatlar"), icon: TrendingDown, setting: undefined },
    { href: "/admin/revenue", label: tr("Daromad & Foyda"), icon: TrendingUp, setting: undefined },
    { href: "/admin/report", label: tr("Sotuvlar Hisobot"), icon: BarChart3, setting: undefined },
    { href: "/admin/staff", label: tr("Hodimlar"), icon: Users, setting: undefined },
    { href: "/admin/ai-analytics", label: tr("AI Analytics"), icon: Brain, setting: undefined },
    { href: "/admin/settings", label: tr("Funksiyalar"), icon: Settings2, setting: undefined },
  ];

  const waiterLinks = [
    { href: "/waiter/tables", label: tr("Xona va Stollar"), icon: Table2, setting: undefined as string | undefined },
    { href: "/waiter/orders", label: tr("Buyurtmalar"), icon: ClipboardList, setting: undefined as string | undefined },
    { href: "/waiter/bookings", label: tr("Bronlar"), icon: Receipt, setting: "roomBookingEnabled" },
  ];

  const kassirLinks = [
    { href: "/kassir/dashboard", label: tr("Kassa paneli"), icon: LayoutDashboard, setting: undefined },
    { href: "/admin/pos", label: tr("Kassa POS"), icon: MonitorSmartphone, setting: undefined },
    { href: "/admin/online-orders", label: tr("Onlayn buyurtmalar"), icon: Globe, setting: undefined },
    { href: "/dastavkachi/orders", label: tr("Yetkazish"), icon: Truck, setting: undefined },
    { href: "/admin/products", label: tr("Mahsulotlar"), icon: UtensilsCrossed, setting: undefined },
    { href: "/admin/inventory", label: tr("Omborxona"), icon: Warehouse, setting: undefined },
    { href: "/admin/rooms", label: tr("Xonalar & Stollar"), icon: DoorOpen, setting: "roomBookingEnabled" },
    { href: "/admin/debts", label: tr("Qarz Daftar"), icon: Receipt, setting: undefined },
    { href: "/admin/expenses", label: tr("Xarajatlar"), icon: TrendingDown, setting: undefined },
    { href: "/admin/revenue", label: tr("Daromad & Foyda"), icon: TrendingUp, setting: undefined },
  ];

  const oshpazLinks = [
    { href: "/oshpaz/orders", label: tr("Buyurtmalar"), icon: ChefHat, setting: undefined as string | undefined },
    { href: "/oshpaz/online-orders", label: tr("Onlayn buyurtmalar"), icon: Globe, setting: undefined },
  ];

  const dastavkachiLinks = [
    { href: "/dastavkachi/orders", label: tr("Yetkazish"), icon: Truck, setting: undefined as string | undefined },
    { href: "/dastavkachi/online-orders", label: tr("Onlayn buyurtmalar"), icon: Globe, setting: undefined },
  ];

  const shopAdminLinks = [
    { href: "/retail/dashboard", label: tr("Dashboard"), icon: LayoutDashboard, setting: undefined as string | undefined },
    { href: "/retail/pos", label: tr("Kassa POS"), icon: MonitorSmartphone, setting: undefined },
    { href: "/retail/products", label: tr("Mahsulotlar"), icon: Package, setting: undefined },
    { href: "/retail/inventory", label: tr("Omborxona"), icon: Warehouse, setting: undefined },
    { href: "/retail/daily-sales", label: tr("Kunlik sotuvlar"), icon: ShoppingCart, setting: undefined },
    { href: "/retail/supplier-orders", label: tr("Buyurtmalar"), icon: ClipboardList, setting: undefined },
    { href: "/retail/debts", label: tr("Mijozlar"), icon: Users, setting: undefined },
    { href: "/retail/suppliers", label: tr("Ta'minotchilar"), icon: Truck, setting: undefined },
    { href: "/retail/expenses", label: tr("Xarajatlar"), icon: TrendingDown, setting: undefined },
    { href: "/retail/ai-analytics", label: tr("AI Analytics"), icon: Brain, setting: undefined },
    { href: "/retail/reports", label: tr("Hisobotlar"), icon: BarChart3, setting: undefined },
    { href: "/retail/staff", label: tr("Hodimlar"), icon: Users, setting: undefined },
    { href: "/retail/settings", label: tr("Sozlamalar"), icon: Settings2, setting: undefined },
  ];

  const shopKassirLinks = [
    { href: "/retail/cashier", label: tr("Kassa paneli"), icon: LayoutDashboard, setting: undefined as string | undefined },
    { href: "/retail/pos", label: tr("Kassa POS"), icon: MonitorSmartphone, setting: undefined },
    { href: "/retail/daily-sales", label: tr("Kunlik sotuvlar"), icon: ShoppingCart, setting: undefined },
    { href: "/retail/supplier-orders", label: tr("Buyurtmalar"), icon: ClipboardList, setting: undefined },
    { href: "/retail/debts", label: tr("Mijozlar"), icon: Users, setting: undefined },
    { href: "/retail/products", label: tr("Mahsulotlar"), icon: Package, setting: undefined },
  ];

  const productsLink = { href: "/retail/products", label: tr("Mahsulotlar"), icon: Package, setting: undefined as string | undefined };
  const ordersLink = { href: "/retail/customer-orders", label: tr("Buyurtmalar"), icon: ClipboardList, setting: undefined as string | undefined };
  const myReportLink = { href: "/retail/my-report", label: tr("Hisobotlarim"), icon: BarChart3, setting: undefined as string | undefined };
  const shopWorkerLinks = [{ href: "/retail/worker", label: tr("Dashboard"), icon: LayoutDashboard, setting: undefined }, productsLink, ordersLink, myReportLink];
  const courierLinks = [{ href: "/retail/courier", label: tr("Dashboard"), icon: LayoutDashboard, setting: undefined }, ordersLink, productsLink, myReportLink];

  const warehouseLinks = [
    { href: "/retail/warehouse", label: tr("Ombor paneli"), icon: LayoutDashboard, setting: undefined as string | undefined },
    { href: "/retail/inventory", label: tr("Omborxona"), icon: Warehouse, setting: undefined },
    productsLink,
    { href: "/retail/supplier-orders", label: tr("Buyurtmalar"), icon: ClipboardList, setting: undefined },
    { href: "/retail/suppliers", label: tr("Ta'minotchilar"), icon: Truck, setting: undefined },
  ];

  const supplierLinks = [
    { href: "/supplier/dashboard", label: tr("Dashboard"), icon: LayoutDashboard, setting: undefined as string | undefined },
    { href: "/supplier/shops", label: tr("Korxonalarim"), icon: Store, setting: undefined },
    { href: "/supplier/waybills", label: tr("Yuk xatlarim"), icon: Truck, setting: undefined },
    { href: "/supplier/reports", label: tr("Hisobotlarim"), icon: BarChart3, setting: undefined },
  ];

  const links =
    (userRole === "supplier" ? supplierLinks :
    userRole === "owner" ? ownerLinks :
    userRole === "waiter" ? waiterLinks :
    userRole === "kassir" ? kassirLinks :
    userRole === "oshpaz" ? oshpazLinks :
    userRole === "dastavkachi" ? dastavkachiLinks :
    userRole === "shop_admin" ? shopAdminLinks :
    userRole === "shop_kassir" ? shopKassirLinks :
    userRole === "shop_worker" ? shopWorkerLinks :
    userRole === "warehouse_manager" ? warehouseLinks :
    userRole === "warehouse_delivery" ? courierLinks :
    adminLinks).filter((l) => {
      if (!l.setting || !settings) return true;
      return settings[l.setting as keyof typeof settings] === true;
    });

  const roleLabel = roleName(userRole);

  const SidebarContent = () => (
    <>
      <div className="p-5 flex items-start justify-between border-b border-border">
        <div>
          <img src="/logo.png" alt={tr("Resca POS")} className="h-16 w-auto" />
          {user?.venueName && (
            <p className="text-xs text-muted-foreground mt-1.5 truncate max-w-[170px]">{user.venueName}</p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <LanguageSelect className="text-muted-foreground hover:text-foreground" />
          <ThemeToggle className="text-muted-foreground hover:text-foreground" />
          <button
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {links.map((link) => {
          const isActive = location === link.href || location.startsWith(`${link.href}/`)
            || (link.href === "/retail/supplier-orders" && location === "/retail/customer-orders");
          const count = link.href === "/retail/supplier-orders" || link.href === "/retail/customer-orders" ? waiting : link.href.endsWith("/online-orders") ? online : 0;
          return (
            <Link key={link.href} href={link.href} className="block">
              <div className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-sm ${
                isActive
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
              }`}>
                <link.icon className="h-4 w-4 shrink-0" />
                {link.label}
                {count > 0 && (
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-xs font-bold ${isActive ? "bg-white text-[#cc0000]" : "bg-primary text-primary-foreground"}`} title={tr("Ko'rib chiqilmagan buyurtmalar")}>{count}</span>
                )}
              </div>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-border">
        <Link href="/profile" title={tr("Profil")} className={`flex items-center gap-3 px-2 py-2 mb-2 rounded-xl transition-colors ${location === "/profile" ? "bg-primary/10 ring-1 ring-primary" : "hover:bg-accent"}`}>
          <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-sm font-bold text-primary shrink-0">
            {(user?.name || "?").charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate text-foreground">{user?.name || user?.phone}</p>
            <p className="text-xs text-muted-foreground">{roleLabel}</p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
        <Button
          variant="ghost"
          className="w-full justify-start text-muted-foreground hover:text-red-500 hover:bg-red-500/10 text-sm"
          onClick={handleLogout}
          disabled={logoutMutation.isPending}
        >
          <LogOut className="h-4 w-4 mr-2" />
          {tr("Chiqish")}
        </Button>
      </div>
    </>
  );

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
      {/* ── Desktop sidebar ── */}
      <aside className="hidden md:flex w-64 border-r border-border bg-card flex-col shrink-0">
        <SidebarContent />
      </aside>

      {/* ── Mobile overlay backdrop ── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Mobile slide-in sidebar ── */}
      <aside className={`fixed top-0 left-0 z-50 h-full w-72 bg-card border-r border-border flex flex-col transition-transform duration-300 md:hidden ${
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      }`}>
        <SidebarContent />
      </aside>

      {/* ── Main content ── */}
      <main className="flex-1 flex flex-col overflow-hidden bg-background min-w-0">
        {/* Mobile top bar */}
        <header className="md:hidden flex items-center gap-3 px-4 h-14 border-b border-border bg-card shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label={tr("Menyu")}
            className="relative p-2 -ml-1 rounded-xl text-muted-foreground hover:text-foreground hover:bg-accent active:scale-95 transition-all"
          >
            <Menu className="h-5 w-5" />
            {waiting + online > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-primary" />}
          </button>
          <img src="/logo.png" alt={tr("Resca POS")} className="h-9 w-auto shrink-0" />
          <div className="flex-1 min-w-0 truncate">
            <span className="font-semibold text-foreground text-sm">
              {links.find((l) => location === l.href || location.startsWith(`${l.href}/`))?.label ?? (location === "/profile" ? tr("Profil") : "resca.uz")}
            </span>
            {user?.venueName && (
              <span className="text-xs text-muted-foreground ml-2">· {user.venueName}</span>
            )}
          </div>
          <div className="shrink-0 flex items-center gap-1">
            <NotificationsBell />
            <Link href="/profile" aria-label={tr("Profil")} className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center text-sm font-bold text-primary">
              {(user?.name || "?").charAt(0).toUpperCase()}
            </Link>
          </div>
        </header>

        {/* Desktop top bar — bell on right (admin/kassir/waiter) */}
        {(userRole === "admin" || userRole === "kassir" || userRole === "waiter" || userRole === "shop_admin" || userRole === "shop_kassir") && (
          <header className="hidden md:flex items-center justify-end gap-2 h-12 px-6 border-b border-border bg-card shrink-0">
            <NotificationsBell />
          </header>
        )}

        <SubscriptionBanner />
        <div className="flex-1 overflow-auto p-3 sm:p-4 md:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}

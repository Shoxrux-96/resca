import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { connectLive, subscribeLive } from "@/lib/live";
import { Switch, Route, Router as WouterRouter, Redirect, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { ThemeProvider } from "@/hooks/use-theme";
import { Layout } from "@/components/layout";
import NotFound from "@/pages/not-found";
import Login from "@/pages/login";
import { ROLE_HOME } from "@/lib/roles";
import Pricing from "@/pages/pricing";
import Contact from "@/pages/contact";
import Privacy from "@/pages/privacy";

import OwnerDashboard from "@/pages/owner/dashboard";
import OwnerVenues from "@/pages/owner/venues";
import OwnerVenueDetail from "@/pages/owner/venue-detail";
import OwnerUsers from "@/pages/owner/users";
import OwnerTariff from "@/pages/owner/tariff";
import OwnerPayments from "@/pages/owner/payments";
import OwnerReports from "@/pages/owner/reports";
import MenuPage from "@/pages/menu";

import AdminDashboard from "@/pages/admin/dashboard";
import AdminPos from "@/pages/admin/pos";
import AdminProducts from "@/pages/admin/products";
import AdminDebts from "@/pages/admin/debts";
import AdminRooms from "@/pages/admin/rooms";
import AdminReport from "@/pages/admin/report";
import AdminInventory from "@/pages/admin/inventory";
import AdminSettings from "@/pages/admin/settings";
import AdminExpenses from "@/pages/admin/expenses";
import AdminRevenue from "@/pages/admin/revenue";
import AiAnalytics from "@/pages/admin/ai-analytics";

import WaiterTables from "@/pages/waiter/tables";
import WaiterOrders from "@/pages/waiter/orders";
import WaiterOrder from "@/pages/waiter/order";
import WaiterBookings from "@/pages/waiter/bookings";

import OshpazOrders from "@/pages/oshpaz/orders";

import KassirDashboard from "@/pages/kassir/dashboard";
import DastavkachiOrders from "@/pages/dastavkachi/orders";
import OnlineOrdersPage from "@/pages/online-orders";
import ShopOrder from "@/pages/shop-order";
import CustomerOrders from "@/pages/retail/customer-orders";

import RetailDashboard from "@/pages/retail/dashboard";
import CashierPanel from "@/pages/retail/cashier";
import WarehousePanel from "@/pages/retail/warehouse";
import CourierPanel from "@/pages/retail/courier";
import WorkerPanel from "@/pages/retail/worker";
import MyReport from "@/pages/retail/my-report";
import RetailPos from "@/pages/retail/pos";
import RetailProducts from "@/pages/retail/products";
import RetailInventory from "@/pages/retail/inventory";
import RetailDailySales from "@/pages/retail/daily-sales";
import RetailSuppliers from "@/pages/retail/suppliers";
import RetailReports from "@/pages/retail/reports";
import Staff from "@/pages/retail/staff";
import ProfilePage from "@/pages/profile";
import RetailSettings from "@/pages/retail/settings";
import SupplierOrders from "@/pages/retail/supplier-orders";
import RetailDebts from "@/pages/retail/debts";
import RetailAiAnalytics from "@/pages/retail/ai-analytics";
import RetailExpenses from "@/pages/retail/expenses";
import PriceHistory from "@/pages/retail/price-history";
import SupplierDashboard from "@/pages/supplier/dashboard";
import SupplierShops from "@/pages/supplier/shops";
import SupplierWaybills from "@/pages/supplier/waybills";
import SupplierReports from "@/pages/supplier/reports";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

const Home = lazy(() => import("@/pages/home")); // GSAP va rasmlar faqat bosh sahifada yuklanadi

type AppRole = "owner" | "admin" | "kassir" | "waiter" | "oshpaz" | "dastavkachi"
  | "shop_admin" | "shop_kassir" | "warehouse_manager" | "warehouse_delivery" | "shop_worker" | "supplier";


function ProtectedRoute({
  component: Component,
  roles,
}: {
  component: React.ComponentType;
  roles: AppRole[];
}) {
  const { user, isAuthenticated } = useAuth();
  const userRole = (user?.role as string) ?? "";

  if (!isAuthenticated) return <Redirect to="/login" />;

  if (!roles.includes(userRole as AppRole)) {
    const home = ROLE_HOME[userRole as AppRole] ?? "/login";
    return <Redirect to={home} />;
  }

  return (
    <Layout>
      <Component />
    </Layout>
  );
}

function RootRedirect() {
  const { user, isAuthenticated } = useAuth();
  const userRole = (user?.role as string) ?? "";
  if (!isAuthenticated) return <Redirect to="/login" />;
  const home = ROLE_HOME[userRole as AppRole] ?? "/login";
  return <Redirect to={home} />;
}

let wentBack = false; // brauzerning orqaga/oldinga tugmasi: joyni brauzerning o'zi tiklaydi
window.addEventListener("popstate", () => { wentBack = true; });

/** Yangi sahifa tepasidan ochiladi. Birinchi ochilish va F5 da joyga tegilmaydi. */
function useStartAtTop() {
  const [path] = useLocation();
  const shown = useRef(path);
  useLayoutEffect(() => {
    if (shown.current !== path && !wentBack) window.scrollTo(0, 0);
    shown.current = path;
    wentBack = false;
  }, [path]);
}

function Router() {
  useStartAtTop();
  return (
    <Switch>
      <Route path="/">{() => <Suspense fallback={<div className="min-h-screen bg-background" />}><Home /></Suspense>}</Route>
      <Route path="/login" component={Login} />
      <Route path="/pricing" component={Pricing} />
      <Route path="/contact" component={Contact} />
      <Route path="/privacy" component={Privacy} />

      {/* Public routes */}
      <Route path="/menu/:venueName" component={MenuPage} />
      <Route path="/tg-menu/:shopId" component={ShopOrder} /> {/* eski botlar va QR kodlar uchun */}
      <Route path="/shop/:shopId" component={ShopOrder} />

      {/* Online Orders — admin/kassir/oshpaz/dastavkachi */}
      <Route path="/admin/online-orders" component={() => <ProtectedRoute component={OnlineOrdersPage} roles={["admin", "kassir"]} />} />
      <Route path="/kassir/online-orders" component={() => <ProtectedRoute component={OnlineOrdersPage} roles={["kassir"]} />} />
      <Route path="/oshpaz/online-orders" component={() => <ProtectedRoute component={OnlineOrdersPage} roles={["oshpaz"]} />} />
      <Route path="/dastavkachi/online-orders" component={() => <ProtectedRoute component={OnlineOrdersPage} roles={["dastavkachi"]} />} />

      {/* Owner routes */}
      <Route path="/owner/dashboard" component={() => <ProtectedRoute component={OwnerDashboard} roles={["owner"]} />} />
      <Route path="/owner/venues" component={() => <ProtectedRoute component={OwnerVenues} roles={["owner"]} />} />
      <Route path="/owner/venues/:id" component={() => <ProtectedRoute component={OwnerVenueDetail} roles={["owner"]} />} />
      <Route path="/owner/users" component={() => <ProtectedRoute component={OwnerUsers} roles={["owner"]} />} />
      <Route path="/owner/tariff" component={() => <ProtectedRoute component={OwnerTariff} roles={["owner"]} />} />
      <Route path="/owner/payments" component={() => <ProtectedRoute component={OwnerPayments} roles={["owner"]} />} />
      <Route path="/owner/reports" component={() => <ProtectedRoute component={OwnerReports} roles={["owner"]} />} />

      {/* Admin routes */}
      <Route path="/admin/dashboard" component={() => <ProtectedRoute component={AdminDashboard} roles={["admin", "kassir"]} />} />
      <Route path="/admin/pos" component={() => <ProtectedRoute component={AdminPos} roles={["admin", "kassir"]} />} />
      <Route path="/admin/products" component={() => <ProtectedRoute component={AdminProducts} roles={["admin", "kassir"]} />} />
      <Route path="/admin/rooms" component={() => <ProtectedRoute component={AdminRooms} roles={["admin", "kassir"]} />} />
      <Route path="/admin/staff" component={() => <ProtectedRoute component={Staff} roles={["admin"]} />} />
      <Route path="/admin/inventory" component={() => <ProtectedRoute component={AdminInventory} roles={["admin", "kassir"]} />} />
      <Route path="/admin/debts" component={() => <ProtectedRoute component={AdminDebts} roles={["admin", "kassir"]} />} />
      <Route path="/admin/report" component={() => <ProtectedRoute component={AdminReport} roles={["admin"]} />} />
      <Route path="/admin/expenses" component={() => <ProtectedRoute component={AdminExpenses} roles={["admin", "kassir"]} />} />
      <Route path="/admin/revenue" component={() => <ProtectedRoute component={AdminRevenue} roles={["admin", "kassir"]} />} />
      <Route path="/admin/settings" component={() => <ProtectedRoute component={AdminSettings} roles={["admin"]} />} />
      <Route path="/admin/ai-analytics" component={() => <ProtectedRoute component={AiAnalytics} roles={["admin"]} />} />

      {/* Kassir routes */}
      <Route path="/kassir/dashboard" component={() => <ProtectedRoute component={KassirDashboard} roles={["kassir", "owner"]} />} />

      {/* Waiter routes */}
      <Route path="/waiter/orders" component={() => <ProtectedRoute component={WaiterOrders} roles={["waiter"]} />} />
      <Route path="/waiter/tables" component={() => <ProtectedRoute component={WaiterTables} roles={["waiter"]} />} />
      <Route path="/waiter/bookings" component={() => <ProtectedRoute component={WaiterBookings} roles={["waiter"]} />} />
      <Route path="/waiter/table/:tableId" component={() => <ProtectedRoute component={WaiterOrder} roles={["waiter"]} />} />

      {/* Oshpaz routes */}
      <Route path="/oshpaz/orders" component={() => <ProtectedRoute component={OshpazOrders} roles={["oshpaz"]} />} />


      {/* Dastavkachi routes — admin ham kira oladi */}
      <Route path="/dastavkachi/orders" component={() => <ProtectedRoute component={DastavkachiOrders} roles={["dastavkachi", "admin", "kassir"]} />} />

      {/* Retail routes */}
      <Route path="/retail/dashboard" component={() => <ProtectedRoute component={RetailDashboard} roles={["shop_admin"]} />} />
      <Route path="/retail/cashier" component={() => <ProtectedRoute component={CashierPanel} roles={["shop_kassir"]} />} />
      <Route path="/retail/courier" component={() => <ProtectedRoute component={CourierPanel} roles={["warehouse_delivery"]} />} />
      <Route path="/retail/worker" component={() => <ProtectedRoute component={WorkerPanel} roles={["shop_worker"]} />} />
      <Route path="/retail/my-report" component={() => <ProtectedRoute component={MyReport} roles={["warehouse_delivery", "shop_worker"]} />} />
      <Route path="/retail/warehouse" component={() => <ProtectedRoute component={WarehousePanel} roles={["warehouse_manager"]} />} />
      <Route path="/retail/pos" component={() => <ProtectedRoute component={RetailPos} roles={["shop_admin", "shop_kassir"]} />} />
      <Route path="/retail/products" component={() => <ProtectedRoute component={RetailProducts} roles={["shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]} />} />
      <Route path="/retail/inventory" component={() => <ProtectedRoute component={RetailInventory} roles={["shop_admin", "warehouse_manager"]} />} />
      <Route path="/retail/daily-sales" component={() => <ProtectedRoute component={RetailDailySales} roles={["shop_admin", "shop_kassir"]} />} />
      <Route path="/retail/suppliers" component={() => <ProtectedRoute component={RetailSuppliers} roles={["shop_admin", "warehouse_manager"]} />} />
      <Route path="/retail/reports" component={() => <ProtectedRoute component={RetailReports} roles={["shop_admin"]} />} />
      <Route path="/retail/staff" component={() => <ProtectedRoute component={Staff} roles={["shop_admin"]} />} />
      <Route path="/retail/ai-analytics" component={() => <ProtectedRoute component={RetailAiAnalytics} roles={["shop_admin"]} />} />
      <Route path="/retail/settings" component={() => <ProtectedRoute component={RetailSettings} roles={["shop_admin"]} />} />
      <Route path="/retail/supplier-orders" component={() => <ProtectedRoute component={SupplierOrders} roles={["shop_admin", "shop_kassir", "warehouse_manager"]} />} />
      <Route path="/retail/customer-orders" component={() => <ProtectedRoute component={CustomerOrders} roles={["shop_admin", "shop_kassir", "warehouse_delivery", "shop_worker"]} />} />
      <Route path="/retail/debts" component={() => <ProtectedRoute component={RetailDebts} roles={["shop_admin", "shop_kassir"]} />} />
      <Route path="/retail/expenses" component={() => <ProtectedRoute component={RetailExpenses} roles={["shop_admin"]} />} />
      <Route path="/retail/price-history" component={() => <ProtectedRoute component={PriceHistory} roles={["shop_admin"]} />} />

      <Route path="/profile" component={() => <ProtectedRoute component={ProfilePage} roles={Object.keys(ROLE_HOME) as AppRole[]} />} />

      {/* Ta'minotchi kabineti */}
      <Route path="/supplier/dashboard" component={() => <ProtectedRoute component={SupplierDashboard} roles={["supplier"]} />} />
      <Route path="/supplier/shops" component={() => <ProtectedRoute component={SupplierShops} roles={["supplier"]} />} />
      <Route path="/supplier/reports" component={() => <ProtectedRoute component={SupplierReports} roles={["supplier"]} />} />
      <Route path="/supplier/waybills" component={() => <ProtectedRoute component={SupplierWaybills} roles={["supplier"]} />} />

      <Route component={NotFound} />
    </Switch>
  );
}

// Ma'lumot boshqa joyda (mobil ilova, boshqa kassa) o'zgarsa, ochiq sahifa o'zi yangilanadi
function LiveSync() {
  const { token } = useAuth();
  useEffect(() => (token ? connectLive(token) : undefined), [token]);
  useEffect(() => subscribeLive(() => { queryClient.invalidateQueries(); }), []);
  return null;
}

function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AuthProvider>
            <LiveSync />
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
              <Router />
            </WouterRouter>
          </AuthProvider>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;

import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/i18n";

const CUSTOMER_ROLES = ["shop_admin", "shop_kassir", "warehouse_delivery"];
const SUPPLIER_ROLES = ["shop_admin", "shop_kassir", "warehouse_manager"];

/** Ko'rib chiqilmagan ta'minotchi yuk xatlari va mijoz buyurtmalari soni. Jonli signal kelganda qayta yuklanadi. */
export function useWaitingOrders() {
  const { user } = useAuth();
  const role = (user?.role as string) ?? "";
  const { data: waybills } = useQuery({
    queryKey: ["incoming-waybills", user?.id],
    enabled: SUPPLIER_ROLES.includes(role),
    queryFn: () => apiFetch<{ count: number }>("/api/retail/supplier-orders/incoming-count"),
  });
  const { data: customers } = useQuery({
    queryKey: ["incoming-customer-orders", user?.id],
    enabled: CUSTOMER_ROLES.includes(role),
    queryFn: () => apiFetch<{ count: number }>("/api/retail/customer-orders/incoming-count"),
  });
  return { supplier: waybills?.count ?? 0, customer: customers?.count ?? 0, seesBoth: CUSTOMER_ROLES.includes(role) && SUPPLIER_ROLES.includes(role) };
}

/** "Buyurtmalar" bo'limining ikki sahifasi. Faqat ikkalasi ham ochiq bo'lgan hodimga ko'rinadi. */
export function OrdersTabs() {
  const [location] = useLocation();
  const { supplier, customer, seesBoth } = useWaitingOrders();
  if (!seesBoth) return null;
  return (
    <nav aria-label={tr("Buyurtmalar")} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
      {[
        { href: "/retail/supplier-orders", label: tr("Ta'minotchi buyurtmalari"), count: supplier },
        { href: "/retail/customer-orders", label: tr("Mijoz buyurtmalari"), count: customer },
      ].map(t => (
        <Link key={t.href} href={t.href} aria-current={location === t.href ? "page" : undefined}
          className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium ${location === t.href ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          {t.label}
          {t.count > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

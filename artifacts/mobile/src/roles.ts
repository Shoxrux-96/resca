// Qaysi rol qaysi bo'limni ko'radi. Haqiqiy ruxsat serverda (permissions.py), bu faqat menyu
import { tr } from "./i18n";

export const ROLE_NAMES: Record<string, string> = {
  owner: tr("Egasi"), admin: tr("Admin"), kassir: tr("Kassir"), waiter: tr("Afitsiant"), oshpaz: tr("Oshpaz"), dastavkachi: tr("Kuryer"),
  shop_admin: tr("Admin"), shop_kassir: tr("Kassir"), warehouse_manager: tr("Ombor mudiri"), warehouse_delivery: tr("Kuryer"), shop_worker: tr("Ishchi"), supplier: tr("Ta'minotchi"),
};
type Tab = "sell" | "orders" | "supplies" | "products" | "shops" | "waybills" | "reports" | "tables";
const TABS: Record<string, Tab[]> = {
  shop_admin: ["sell", "orders", "supplies", "products"],
  shop_kassir: ["sell", "orders", "products"],
  shop_worker: ["orders", "products"],
  warehouse_delivery: ["orders", "products"],
  warehouse_manager: ["supplies", "products"],
  waiter: ["tables"],
  kassir: ["sell", "orders", "products"],
  admin: ["sell", "orders", "products"],
  dastavkachi: ["orders"],
  supplier: ["shops", "waybills", "reports"],
};
export const canSee = (role: string, tab: Tab) => TABS[role]?.includes(tab) ?? false;
/** Tannarx va foyda ko'rinadigan partiyalar */
export const seesBatches = (role: string) => ["admin", "shop_admin", "warehouse_manager"].includes(role);
/** Kafe va restoran rollari: do'kon bilan bo'limlari bir xil, ichi boshqa */
export const isCafe = (role: string) => ["admin", "kassir", "waiter", "oshpaz", "dastavkachi"].includes(role);
export const scans = (role: string) => (role in TABS && role !== "supplier" && !isCafe(role)) || role === "admin" || role === "kassir";

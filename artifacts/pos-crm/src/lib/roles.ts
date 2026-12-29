import { tr } from "@/lib/i18n";

/** Hodim lavozimlari: kafe va do'konda bir xil nom. Kodlari har xil, chunki ruxsatlari boshqa. */
const NAMES: Record<string, string> = {
  admin: tr("Admin"), kassir: tr("Kassir"), waiter: tr("Afitsiant"), oshpaz: tr("Oshpaz"), dastavkachi: tr("Kuryer"),
  shop_admin: tr("Admin"), shop_kassir: tr("Kassir"), warehouse_manager: tr("Ombor mudiri"), warehouse_delivery: tr("Kuryer"), shop_worker: tr("Ishchi"),
  supplier: tr("Ta'minotchi"), owner: tr("Egasi"),
};
export const HORECA_ROLES = ["admin", "kassir", "waiter", "oshpaz", "dastavkachi"];
export const RETAIL_ROLES = ["shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"];
export const roleName = (role: string) => NAMES[role] ?? role;
/** Filtr uchun: har bir nom bir marta. */
export const ROLE_NAMES = [...new Set(Object.values(NAMES))];
/** Kirgandan keyin har lavozimning birinchi sahifasi */
export const ROLE_HOME: Record<string, string> = {
  owner: "/owner/dashboard",
  admin: "/admin/dashboard",
  kassir: "/kassir/dashboard",
  waiter: "/waiter/orders",
  oshpaz: "/oshpaz/orders",
  dastavkachi: "/dastavkachi/orders",
  shop_admin: "/retail/dashboard",
  shop_kassir: "/retail/cashier",
  warehouse_manager: "/retail/warehouse",
  warehouse_delivery: "/retail/courier",
  shop_worker: "/retail/worker",
  supplier: "/supplier/dashboard",
};

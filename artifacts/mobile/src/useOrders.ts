// Mijozlarning onlayn buyurtmalari: do'kon va kafeda manzil boshqa, ko'rinish bir xil
import { asOrder, type OnlineOrder } from "./cafe";
import type { Order } from "./retail";
import { isCafe } from "./roles";
import { useLoad, useUser } from "./session";

export function useOrders(enabled = true) {
  const { role, venueId } = useUser(), cafe = isCafe(role), base = `/api/venues/${venueId}`;
  const shop = useLoad<Order[]>(enabled && !cafe ? "/api/retail/customer-orders" : null);
  // Onlayn savdo o'chirilgan kafeda server ro'yxatni bermaydi: avval sozlama so'raladi
  const settings = useLoad<{ onlineOrdersEnabled: boolean }>(enabled && cafe ? `${base}/settings` : null), on = settings.data?.onlineOrdersEnabled;
  const online = useLoad<OnlineOrder[]>(on ? `${base}/online-orders` : null);
  if (!cafe) return { ...shop, off: false, path: (id: number) => `/api/retail/customer-orders/${id}/status` };
  return {
    data: settings.data && !on ? [] : online.data?.map(asOrder) ?? null, error: settings.error || online.error, off: !!settings.data && !on,
    load: () => Promise.all([settings.load(), online.load()]).then(() => {}), refresh: online.refresh, refreshing: online.refreshing, path: (id: number) => `${base}/online-orders/${id}/status`,
  };
}
export const isOpen = (o: Order) => o.status !== "delivered" && o.status !== "cancelled";

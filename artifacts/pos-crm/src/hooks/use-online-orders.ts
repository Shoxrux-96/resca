import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useVenueSettings } from "@/hooks/use-venue-settings";
import { apiFetch } from "@/lib/api";

export type OnlineOrder = {
  id: number; customerName: string; customerPhone: string | null; customerAddress: string | null; telegramUsername: string | null;
  latitude: number | null; longitude: number | null; items: { productId: number; name: string; quantity: number; price: number }[]; totalAmount: number;
  status: "new" | "accepted" | "preparing" | "ready" | "delivering" | "delivered" | "cancelled"; notes: string | null; deliveryType: "pickup" | "delivery";
  acceptedByName: string | null; courierName: string | null; createdAt: string;
};

const ROLES = ["admin", "kassir", "oshpaz", "dastavkachi"];

/** Kafening onlayn buyurtmalari: sahifalar va yon menyudagi sanoq bitta so'rovdan foydalanadi. Yangisi websocket signali bilan keladi. */
export function useOnlineOrders() {
  const { user } = useAuth(), venueId = user?.venueId ?? 0, mine = ROLES.includes(user?.role as string);
  const settings = useVenueSettings().data;
  const query = useQuery<OnlineOrder[]>({
    queryKey: ["online-orders", venueId], enabled: mine && !!venueId && !!settings?.onlineOrdersEnabled, refetchInterval: 60_000,
    queryFn: () => apiFetch(`/api/venues/${venueId}/online-orders`),
  });
  const off = !!settings && !settings.onlineOrdersEnabled;
  return { ...query, orders: off ? [] : query.data ?? [], off };
}

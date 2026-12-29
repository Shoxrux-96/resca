// Kafe ekranlari uchun: vaqt yurishi va yangi ish kelganda tebranish
import { useEffect, useRef, useState } from "react";
import { Vibration } from "react-native";

import { batches, bills, type CafeOrder, type OnlineOrder } from "./cafe";
import { useLoad, useUser } from "./session";
import { useOrders } from "./useOrders";

export const useOpenOrders = (enabled = true) => {
  const { venueId } = useUser();
  return useLoad<CafeOrder[]>(enabled ? `/api/venues/${venueId}/open-orders` : null);
};

/** Pishirilayotgan onlayn buyurtmalar. Onlayn savdo o'chirilgan bo'lsa so'ralmaydi. */
export function useOnlineKitchen(enabled = true) {
  const { venueId } = useUser();
  const on = useLoad<{ onlineOrdersEnabled: boolean }>(enabled ? `/api/venues/${venueId}/settings` : null).data?.onlineOrdersEnabled;
  return useLoad<OnlineOrder[]>(on ? `/api/venues/${venueId}/online-orders?status_filter=preparing` : null);
}

/** Yarim daqiqada bir yangilanadigan vaqt */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Kutib turgan ishlar soni: oshpazga navbat, ofitsiantga tayyor taom, kassir va adminga to'lov, onlayn bo'limga yangi buyurtma. Yangisi qo'shilsa telefon tebranadi. */
export function useCafeAlerts(): { home: number; orders: number } {
  const { role } = useUser(), chef = role === "oshpaz", desk = role === "kassir" || role === "admin", courier = role === "dastavkachi", wanted = chef ? ["sent", "preparing"] : ["ready"];
  const { data } = useOpenOrders(chef || desk || role === "waiter"), cooking = useOnlineKitchen(chef).data, web = useOrders(desk || courier).data;
  const seen = useRef<Set<string> | null>(null);
  const home = desk ? bills(data ?? []).filter(b => b.closed).map(b => `bill-${b.orders.map(o => o.id).join("-")}`)
    : [...batches(data ?? []).filter(b => wanted.includes(b.status)).map(b => b.key), ...(cooking ?? []).map(o => `web-${o.id}`)];
  const orders = (web ?? []).filter(o => o.status === "new" || (o.status === "ready" && (courier ? o.deliveryType === "delivery" : o.deliveryType !== "delivery"))).map(o => `${o.status}-${o.id}`);
  const loaded = courier ? !!web : desk ? !!data && !!web : !!data, text = loaded ? [...home, ...orders].join() : undefined;
  useEffect(() => {
    if (text === undefined) return;
    const now = text ? text.split(",") : [];
    if (seen.current && role !== "admin" && now.some(k => !seen.current!.has(k))) Vibration.vibrate([0, 400, 200, 400]);
    seen.current = new Set(now);
  }, [text, role]);
  return { home: home.length, orders: orders.length };
}

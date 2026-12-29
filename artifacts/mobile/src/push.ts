// Yangi buyurtma va yuk xati xabarlari: ilova yopiq bo'lsa ham telefonga keladi (Firebase)
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";

import { request, type Session } from "./api";
import { canSee } from "./roles";
import { tr } from "./i18n";

type Lib = typeof import("expo-notifications");
let lib: Lib | null | undefined;
// Expo Go'da va Firebase fayli bo'lmagan ilovada xabar kelmaydi: kutubxona yuklanmaydi, ruxsat ham so'ralmaydi
function notifications(): Lib | null {
  if (lib === undefined) {
    lib = Platform.OS === "android" && !isRunningInExpoGo() && Constants.expoConfig?.extra?.push ? (require("expo-notifications") as Lib) : null;
    lib?.setNotificationHandler({
      handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
    });
  }
  return lib;
}

/** Telefonni serverga yozadi. Ruxsat berilmasa yoki Google xizmati bo'lmasa, ilova xabarlarsiz ishlayveradi. */
async function connect(n: Lib, session: Session) {
  // Android 13+ ruxsatni faqat kanal yaratilgandan keyin so'raydi
  await n.setNotificationChannelAsync("orders", { name: tr("Buyurtma va yuklar"), importance: n.AndroidImportance.HIGH });
  const { granted } = await n.requestPermissionsAsync();
  if (!granted) return;
  const { data } = await n.getDevicePushTokenAsync();
  await request(session.server, "/api/push/device", session.token, { token: data });
}

/** Ilovadan chiqishda: bu telefonga endi xabar kelmaydi. */
export async function disconnect() {
  await notifications()?.unregisterForNotificationsAsync();
}

const SCREENS = { "/retail/customer-orders": ["orders", "/orders"], "/retail/supplier-orders": ["supplies", "/supplies"], "/waiter/orders": ["home", "/"], "/oshpaz/orders": ["home", "/"],
  "/kassir/dashboard": ["home", "/"], "/admin/online-orders": ["orders", "/orders"], "/dastavkachi/orders": ["orders", "/orders"] } as const;

export function usePush(session: Session) {
  useEffect(() => {
    const n = notifications();
    if (n) connect(n, session).catch(() => {});
  }, [session]);

  const role = session.user.role;
  useEffect(() => {
    const n = notifications();
    if (!n) return;
    // Xabar bosilsa, o'sha bo'lim ochiladi
    const open = (r: ReturnType<Lib["getLastNotificationResponse"]>) => {
      const target = SCREENS[r?.notification.request.content.data?.url as keyof typeof SCREENS];
      if (!r) return;
      n.clearLastNotificationResponse();
      if (target && (target[0] === "home" || canSee(role, target[0]))) router.navigate(target[1]);
    };
    open(n.getLastNotificationResponse()); // ilova shu xabar bilan ochilgan bo'lsa
    const sub = n.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [role]);
}

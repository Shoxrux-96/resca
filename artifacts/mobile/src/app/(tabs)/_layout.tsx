import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ColorValue } from "react-native";

import type { Session } from "../../api";
import type { IconName } from "../../kit";
import { Logo } from "../../Logo";
import { canSee, isCafe } from "../../roles";
import { usePush } from "../../push";
import { useLoad, useSession, useUser } from "../../session";
import { colors } from "../../ui";
import { useCafeAlerts } from "../../useCafe";
import { tr } from "../../i18n";

function Push({ session }: { session: Session }) {
  usePush(session);
  return null;
}

export default function TabsLayout() {
  const { session } = useSession();
  const { role } = useUser();
  const waiting = useLoad<{ count: number }>(canSee(role, "orders") && role !== "shop_worker" && !isCafe(role) ? "/api/retail/customer-orders/incoming-count" : null).data?.count;
  const supplies = useLoad<{ count: number }>(canSee(role, "supplies") ? "/api/retail/supplier-orders/incoming-count" : null).data?.count;
  const cafe = useCafeAlerts();
  const tab = (title: string, icon: IconName, visible = true, badge?: number) => ({
    title, tabBarBadge: badge || undefined,
    tabBarIcon: ({ color, size }: { color: ColorValue | null; size: number }) => <Ionicons name={icon} color={(color ?? colors.muted) as string} size={size} />,
    ...(visible ? {} : { href: null }),
  });
  return (
    <>
    {session ? <Push session={session} /> : null}
    <Tabs screenOptions={{
      tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted, tabBarHideOnKeyboard: true, tabBarBadgeStyle: { backgroundColor: colors.primary, color: "#fff" },
      headerTitleStyle: { fontWeight: "700", color: colors.text },
    }}>
      <Tabs.Screen name="index" options={{ ...(role === "oshpaz" ? tab(tr("Oshxona"), "restaurant-outline", true, cafe.home) : tab(tr("Asosiy"), "home-outline", true, cafe.home)), headerTitle: () => <Logo height={44} /> }} />
      <Tabs.Screen name="tables" options={tab(tr("Stollar"), "grid-outline", canSee(role, "tables"))} />
      <Tabs.Screen name="sell" options={tab(tr("Sotish"), "cart-outline", canSee(role, "sell"))} />
      <Tabs.Screen name="orders" options={tab(tr("Buyurtmalar"), "receipt-outline", canSee(role, "orders"), waiting ?? cafe.orders)} />
      <Tabs.Screen name="supplies" options={tab(tr("Yuklar"), "cube-outline", canSee(role, "supplies"), supplies)} />
      <Tabs.Screen name="shops" options={tab(tr("Korxonalar"), "storefront-outline", canSee(role, "shops"))} />
      <Tabs.Screen name="waybills" options={tab(tr("Yuk xatlari"), "document-text-outline", canSee(role, "waybills"))} />
      <Tabs.Screen name="reports" options={tab(tr("Hisobot"), "bar-chart-outline", canSee(role, "reports"))} />
      <Tabs.Screen name="products" options={isCafe(role) ? tab(tr("Mahsulotlar"), "restaurant-outline", canSee(role, "products")) : tab(tr("Mahsulotlar"), "pricetags-outline", canSee(role, "products"))} />
      <Tabs.Screen name="profile" options={tab(tr("Profil"), "person-outline")} />
    </Tabs>
    </>
  );
}

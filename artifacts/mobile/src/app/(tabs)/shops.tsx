import { useState } from "react";
import { Image, Linking, Text, View } from "react-native";

import { Avatar, call, Empty, kit, openMap, Page, SearchBox, Small, Waiting } from "../../kit";
import { useLoad, useSession } from "../../session";
import { colors, styles } from "../../ui";
import type { Shop } from "../../waybill";
import { tr } from "../../i18n";

const TYPES: Record<string, string> = { supermarket: tr("Supermarket"), grocery: tr("Do'kon"), minimarket: tr("Minimarket"), cafe: tr("Kafe"), restaurant: tr("Restoran"), fastfood: tr("Fastfood") };
/** "@nom", "t.me/nom" yoki to'liq havola → foydalanuvchi nomi. */
const handle = (v: string) => v.trim().replace(/\/+$/, "").split("/").pop()!.replace(/^@/, "").split("?")[0];
const open = (url: string) => { Linking.openURL(url).catch(() => {}); };

export default function Shops() {
  const { session } = useSession();
  const { data, error, load, refresh, refreshing } = useLoad<Shop[]>("/api/supplier/shops");
  const [search, setSearch] = useState("");
  if (!data) return <Waiting error={error} onRetry={load} />;
  const q = search.trim().toLowerCase(), shown = data.filter(s => [s.name, s.phone, s.address, s.area].some(v => v?.toLowerCase().includes(q)));
  const logo = (url: string) => (/^(https?:|data:)/.test(url) ? url : `${session?.server.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`);
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Text style={styles.muted}>{tr("Sizni ta'minotchi qilib qo'shgan korxonalar: {0} ta", data.length)}</Text>
      {data.length ? <View style={{ flexDirection: "row" }}><SearchBox value={search} onChange={setSearch} placeholder={tr("Nomi, telefoni yoki manzili")} /></View> : null}
      {shown.map(s => (
        <View key={s.venueId} style={[styles.card, { gap: 10 }]}>
          <View style={[kit.row, { gap: 12 }]}>
            {s.logoUrl ? <Image source={{ uri: logo(s.logoUrl) }} style={{ width: 46, height: 46, borderRadius: 10 }} /> : <Avatar name={s.name} size={46} />}
            <View style={{ flex: 1 }}><Text style={kit.bold}>{s.name}</Text>{s.type ? <Text style={styles.muted}>{TYPES[s.type] ?? s.type}</Text> : null}</View>
          </View>
          {[[tr("Manzil"), [s.address, s.area].filter(Boolean).join("\n")], [tr("Telefon"), s.phone]].map(([label, value]) => (
            <View key={label}><Text style={[styles.muted, { fontSize: 12 }]}>{label}</Text><Text style={{ color: value ? colors.text : colors.muted }}>{value || tr("Kiritilmagan")}</Text></View>
          ))}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(s.phone ?? "").split(/[,;]/).filter(p => p.trim()).map(p => <Small key={p} title={tr("Qo'ng'iroq")} icon="call-outline" onPress={() => call(p.replace(/[^\d+]/g, ""))} />)}
            {s.latitude != null && s.longitude != null ? <Small title={tr("Xarita")} icon="location-outline" onPress={() => openMap(s.latitude!, s.longitude!)} /> : null}
            {s.telegram ? <Small title={`@${handle(s.telegram)}`} icon="paper-plane-outline" onPress={() => open(`https://t.me/${encodeURIComponent(handle(s.telegram!))}`)} /> : null}
            {s.instagram ? <Small title={`@${handle(s.instagram)}`} icon="logo-instagram" onPress={() => open(`https://instagram.com/${encodeURIComponent(handle(s.instagram!))}`)} /> : null}
          </View>
        </View>
      ))}
      {shown.length ? null : <Empty>{data.length ? tr("Korxona topilmadi") : tr("Sizni hali birorta korxona ta'minotchi qilib qo'shmagan")}</Empty>}
    </Page>
  );
}

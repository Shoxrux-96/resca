// Mijozlar buyurtma beradigan sahifa: yoqish, havola va QR kod (saytdagi ShopLink)
import QRCode from "qrcode";
import { useState } from "react";
import { Alert, Linking, Share, Switch, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { BotSheet } from "./BotSheet";
import { Small } from "./kit";
import { useLoad, useSend, useSession, useUser } from "./session";
import { Sheet } from "./Sheet";
import { colors, styles } from "./ui";
import { tr } from "./i18n";

function Qr({ text }: { text: string }) {
  const { size, data } = QRCode.create(text).modules, quiet = 3, full = size + quiet * 2;
  let d = "";
  for (let i = 0; i < size * size; i++) if (data[i]) d += `M${(i % size) + quiet},${Math.floor(i / size) + quiet}h1v1h-1z`;
  return <Svg width="100%" style={{ aspectRatio: 1, backgroundColor: "#fff" }} viewBox={`0 0 ${full} ${full}`}><Path d={d} fill="#000" /></Svg>;
}

export function ShopLink() {
  const { venueId, role } = useUser(), { session } = useSession(), { send, busy } = useSend();
  const settings = useLoad<{ onlineOrdersEnabled: boolean }>(`/api/venues/${venueId}/settings`);
  const [qr, setQr] = useState(false);
  const [bot, setBot] = useState(false);
  if (!settings.data || !session) return null;
  const on = settings.data.onlineOrdersEnabled, cafe = role === "admin", admin = cafe || role === "shop_admin";
  const url = `${session.server.replace(/\/+$/, "")}/shop/${venueId}`, local = /^http:\/\/(localhost|127\.|10\.|192\.168\.)/.test(url);
  const toggle = async (value: boolean) => {
    try {
      await send(`/api/venues/${venueId}/settings`, { onlineOrdersEnabled: value }, "PATCH");
      settings.setData(old => ({ ...old!, onlineOrdersEnabled: value }));
    } catch (e) {
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
    }
  };
  return (
    <View style={[styles.card, { padding: 12, gap: 8 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "700", color: colors.text }}>{on ? tr("Onlayn buyurtma ochiq") : tr("Onlayn buyurtma yopiq")}</Text>
          <Text style={[styles.muted, { fontSize: 12 }]}>
            {!on ? (admin ? tr("Yoqsangiz, mahsulotlar va narxlar havolani ochgan har kimga ko'rinadi") : tr("Uni admin yoqadi"))
              : local ? tr("Bu havola faqat shu yerdagi Wi-Fi'da ochiladi") : tr("Havolani mijozlarga yuboring yoki QR kodni ko'rinadigan joyga iling")}
          </Text>
        </View>
        {admin ? <Switch accessibilityLabel={tr("Onlayn buyurtma qabul qilish")} value={on} disabled={busy} onValueChange={toggle} trackColor={{ true: "#FFB3B3", false: colors.border }} thumbColor={on ? colors.primary : "#fff"} /> : null}
      </View>
      {on ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Small title={tr("Ulashish")} icon="share-social-outline" onPress={() => { Share.share({ message: url }).catch(() => {}); }} />
          <Small title={tr("QR kod")} icon="qr-code-outline" onPress={() => setQr(true)} />
          <Small title={tr("Ochish")} icon="open-outline" onPress={() => { Linking.openURL(url).catch(() => {}); }} />
        </View>
      ) : null}
      {admin ? <Small title={tr("Telegram bot")} icon="paper-plane-outline" onPress={() => setBot(true)} /> : null}
      {bot ? <BotSheet cafe={cafe} onClose={() => setBot(false)} /> : null}
      {qr ? <Sheet title={tr("Buyurtma uchun QR kod")} onClose={() => setQr(false)}><Text style={styles.muted}>{tr("Mijoz telefon kamerasi bilan skanerlasa, buyurtma sahifasi ochiladi.")}</Text><Qr text={url} /><Text selectable style={{ textAlign: "center", color: colors.text }}>{url}</Text></Sheet> : null}
    </View>
  );
}

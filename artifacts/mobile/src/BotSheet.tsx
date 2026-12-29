// Do'kon yoki kafe botini ulash va uzish (saytdagi Sozlamalar > Telegram bot)
import { useState } from "react";
import { Alert, Linking, Text, TextInput, View } from "react-native";

import { Heading, Pill, Small, Waiting } from "./kit";
import { useLoad, useSend, useUser } from "./session";
import { Sheet } from "./Sheet";
import { Button, colors, styles } from "./ui";
import { tr } from "./i18n";

type Bot = { connected: boolean; working: boolean; username: string | null; problem: string | null };
const open = (url: string) => { Linking.openURL(url).catch(() => {}); };

export function BotSheet({ cafe, onClose }: { cafe: boolean; onClose: () => void }) {
  const { venueId } = useUser(), { send, busy } = useSend();
  const path = `/api/venues/${venueId}/telegram/bot`;
  const { data: bot, error, load, setData } = useLoad<Bot>(path);
  const [token, setToken] = useState("");
  const run = async (job: () => Promise<Bot>, done: string) => {
    try {
      const now = await job();
      setData(() => now);
      setToken("");
      Alert.alert(done);
    } catch (e) {
      Alert.alert(tr("Bajarilmadi"), (e as Error).message);
    }
  };
  const connect = () => run(() => send<Bot>(path, { token: token.trim() }, "PUT"), tr("Bot ulandi"));
  const disconnect = () => Alert.alert(tr("Bot uzilsinmi?"), tr("Mijozlar undan buyurtma bera olmay qoladi, eski buyurtmalar saqlanadi."), [
    { text: tr("Yo'q"), style: "cancel" }, { text: tr("Uzish"), style: "destructive", onPress: () => { run(() => send<Bot>(path, undefined, "DELETE"), tr("Bot uzildi")); } },
  ]);
  const ok = !!bot?.working && !bot.problem;
  return (
    <Sheet title={tr("Telegram bot")} onClose={onClose}>
      {!bot ? <Waiting error={error} onRetry={load} /> : (
        <>
          <Text style={styles.muted}>{tr("Mijoz botda {0} rasmi bilan ko'radi va buyurtma beradi. Buyurtma \"Buyurtmalar\" bo'limiga tushadi, holati o'zgarsa mijozga xabar boradi.", cafe ? tr("menyuni") : tr("mahsulotlaringizni"))}</Text>
          {bot.connected ? (
            <View style={styles.card}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ flex: 1, fontWeight: "700", fontSize: 16, color: colors.text }}>{bot.username ? `@${bot.username}` : tr("Bot")}</Text>
                <Pill label={ok ? tr("Ishlayapti") : tr("Ishlamayapti")} color={ok ? "#047857" : "#B45309"} />
              </View>
              {bot.problem ? <Text style={styles.muted}>{bot.problem}</Text> : null}
              <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                {bot.username ? <Small title={tr("Botni ochish")} icon="open-outline" onPress={() => open(`https://t.me/${bot.username}`)} /> : null}
                <Small title={tr("Uzish")} icon="unlink-outline" danger disabled={busy} onPress={disconnect} />
              </View>
            </View>
          ) : null}
          <Heading>{bot.connected ? tr("Tokenni almashtirish") : tr("Botni ulash")}</Heading>
          <Text style={{ color: colors.text, lineHeight: 21 }}>{tr("1. Telegramda @BotFather ni oching va /newbot yuboring.\n2. Bot nomini va \"bot\" bilan tugaydigan manzilini yozing.\n3. BotFather bergan tokenni shu yerga qo'ying. Uni boshqa hech kimga bermang.")}</Text>
          <Small title="@BotFather ni ochish" icon="paper-plane-outline" onPress={() => open("https://t.me/BotFather")} />
          <TextInput accessibilityLabel={tr("Bot tokeni")} placeholder="123456789:AAE..." placeholderTextColor={colors.muted} style={styles.input} value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} secureTextEntry />
          {token.trim().length >= 20 ? <Button title={tr("Ulash")} loading={busy} onPress={connect} /> : null}
          <Text style={[styles.muted, { fontSize: 13 }]}>{tr("Yangi buyurtma xabarini Telegramda olish uchun admin va kassir botga /start yuborib, profilidagi telefon raqamini ulashsin.")}</Text>
        </>
      )}
    </Sheet>
  );
}

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/i18n";

type Bot = { connected: boolean; working: boolean; username: string | null; problem: string | null };

/** Do'kon yoki kafe o'z botini shu yerda ulaydi: mijoz botda mahsulotlarni ko'rib, buyurtma beradi. */
export default function TelegramBotTab({ venueId, cafe }: { venueId: number; cafe?: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [bot, setBot] = useState<Bot | null>(null);
  const [orders, setOrders] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `/api/venues/${venueId}/telegram/bot`, settings = `/api/venues/${venueId}/settings`;

  useEffect(() => {
    let stale = false;
    Promise.all([apiFetch<Bot>(url), apiFetch<{ onlineOrdersEnabled: boolean }>(settings)])
      .then(([b, s]) => { if (!stale) { setBot(b); setOrders(s.onlineOrdersEnabled); } })
      .catch((e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [venueId]);

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try {
      toast({ title: await job() });
    } catch (e: any) {
      toast({ title: tr("Xato"), description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  const connect = () => run(async () => {
    setBot(await apiFetch<Bot>(url, { method: "PUT", body: JSON.stringify({ token: token.trim() }) }));
    setToken("");
    return tr("Bot ulandi");
  });
  const disconnect = () => {
    if (!confirm(tr("Bot uzilsinmi? Mijozlar undan buyurtma bera olmay qoladi, eski buyurtmalar saqlanadi."))) return;
    run(async () => { setBot(await apiFetch<Bot>(url, { method: "DELETE" })); return tr("Bot uzildi"); });
  };
  const toggle = (value: boolean) => run(async () => {
    await apiFetch(settings, { method: "PATCH", body: JSON.stringify({ onlineOrdersEnabled: value }) });
    setOrders(value);
    qc.invalidateQueries({ queryKey: ["venue-settings"] }); // yon menyudagi bo'limlar shunga qarab chiqadi
    return value ? tr("Buyurtma qabul qilish yoqildi") : tr("Buyurtma qabul qilish o'chirildi");
  });

  if (error) return <Card><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>;
  if (!bot) return <div className="py-8 text-center text-muted-foreground">{tr("Yuklanmoqda...")}</div>;
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2"><Send className="h-5 w-5" />{" "}{tr("Telegram bot")}</CardTitle></CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">{tr("Mijoz botda {0} ko'radi va buyurtma beradi. Buyurtma \"{1}\" sahifasiga tushadi, holati o'zgarsa mijozga xabar boradi.", cafe ? tr("menyuni") : tr("mahsulotlaringizni"), cafe ? tr("Onlayn buyurtmalar") : tr("Mijoz buyurtmalari"))}</p>

        {bot.connected && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div className="flex min-w-0 items-start gap-2 text-sm">
              {bot.working && !bot.problem ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}
              <div className="min-w-0">
                <div className="font-medium">{bot.working ? tr("Bot ishlayapti") : tr("Bot ishlamayapti")}{bot.username && <>: <a href={`https://t.me/${bot.username}`} target="_blank" rel="noreferrer" className="text-primary underline">@{bot.username}</a></>}</div>
                {bot.problem && <div className="break-words text-xs text-muted-foreground">{bot.problem}</div>}
              </div>
            </div>
            <Button size="sm" variant="outline" disabled={busy} onClick={disconnect}>{tr("Uzish")}</Button>
          </div>
        )}

        <label className="flex items-center gap-3">
          <Switch checked={!!orders} disabled={busy} onCheckedChange={toggle} aria-label={tr("Onlayn buyurtma qabul qilish")} />
          <span><span className="block text-sm font-medium">{tr("Onlayn buyurtma qabul qilish")}</span>
            <span className="block text-xs text-muted-foreground">{orders ? tr("{0} mijozlarga ko'rinadi", cafe ? tr("Menyu va narxlar") : tr("Mahsulotlar va sotuv narxlari")) : tr("O'chiq: botdagi buyurtma sahifasi yopiq turadi")}</span></span>
        </label>

        <form className="space-y-2" onSubmit={e => { e.preventDefault(); connect(); }}>
          <label className="block text-sm font-medium" htmlFor="bot-token">{bot.connected ? tr("Tokenni almashtirish") : tr("Bot tokeni")}</label>
          <div className="flex flex-wrap gap-2">
            <Input id="bot-token" type="password" autoComplete="off" className="min-w-0 flex-1 basis-60 font-mono" placeholder="123456789:AAE..." value={token} onChange={e => setToken(e.target.value)} />
            <Button type="submit" disabled={busy || token.trim().length < 20}>{busy ? tr("Kuting...") : tr("Ulash")}</Button>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
            <li>{tr("Telegramda")}{" "}<a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="text-primary underline">{tr("@BotFather")}</a>{" "}{tr("ni oching va /newbot yuboring.")}</li>
            <li>{tr("Bot nomini va \"bot\" bilan tugaydigan manzilini yozing.")}</li>
            <li>{tr("BotFather bergan tokenni shu yerga qo'yib, \"Ulash\" ni bosing. Tokenni boshqa hech kimga bermang.")}</li>
            <li>{tr("Yangi buyurtma xabarini Telegramda olish uchun admin va kassir botga /start yuborib, profilidagi telefon raqamini ulashsin.")}</li>
          </ol>
        </form>
      </CardContent>
    </Card>
  );
}

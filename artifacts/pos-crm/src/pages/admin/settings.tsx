import { useAuth } from "@/hooks/use-auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  QrCode, Image, Globe, Ban, Percent, DoorOpen, UtensilsCrossed,
  AlertTriangle, Settings2, ShieldCheck, UserCog, Bell, BellOff, Send,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import TelegramBotTab from "@/components/telegram-bot-tab";
import { useState, useEffect } from "react";
import { isPushSupported, subscribeToPush, unsubscribeFromPush, isSubscribed } from "@/lib/push-notifications";
import { tr } from "@/lib/i18n";

type VenueSettings = {
  receiptQrEnabled: boolean;
  receiptLogoEnabled: boolean;
  onlineOrdersEnabled: boolean;
  kassirCancelReceipt: boolean;
  kassirGiveDiscount: boolean;
  roomBookingEnabled: boolean;
  waiterCancelOrder: boolean;
  waiterGiveDiscount: boolean;
  kitchenAutoAccept: boolean;
  servicePercent: number;
  inventoryLowAlert: boolean;
};

type SettingItem = {
  key: Exclude<keyof VenueSettings, "servicePercent" | "onlineOrdersEnabled">; // bular o'z bo'limida
  label: string;
  description: string;
  icon: React.ElementType;
  iconColor: string;
  group: string;
};

const SETTINGS_CONFIG: SettingItem[] = [
  // Chek
  { key: "receiptQrEnabled", label: tr("Chekda QR kod"), description: tr("Chek chiqarilganda QR kod qo'shiladi"), icon: QrCode, iconColor: "text-blue-500", group: tr("Chek sozlamalari") },
  { key: "receiptLogoEnabled", label: tr("Chekda logo"), description: tr("Chekda venue logotipi chiqariladi"), icon: Image, iconColor: "text-purple-500", group: tr("Chek sozlamalari") },
  // Buyurtma
  { key: "kitchenAutoAccept", label: tr("Oshxona avtomatik qabul"), description: tr("Yangi buyurtmalar oshxonaga avtomatik qabul qilinadi"), icon: UtensilsCrossed, iconColor: "text-orange-500", group: tr("Buyurtma sozlamalari") },
  // Kassir
  { key: "kassirCancelReceipt", label: tr("Kassir hisobni bekor qilsin"), description: tr("Kassir to'lanmagan hisobdan taomni olib tashlashi yoki buyurtmani bekor qilishi mumkin"), icon: Ban, iconColor: "text-red-500", group: tr("Kassir huquqlari") },
  { key: "kassirGiveDiscount", label: tr("Kassir chegirma bersin"), description: tr("Kassir mahsulotga chegirma qo'yishi mumkin"), icon: Percent, iconColor: "text-amber-500", group: tr("Kassir huquqlari") },
  // Afitsiant
  { key: "waiterCancelOrder", label: tr("Afitsiant buyurtmani bekor qilsin"), description: tr("Afitsiant o'z buyurtmasini bekor qilishi mumkin"), icon: Ban, iconColor: "text-red-400", group: tr("Afitsiant huquqlari") },
  { key: "waiterGiveDiscount", label: tr("Afitsiant chegirma bersin"), description: tr("Afitsiant mahsulotga chegirma qo'yishi mumkin"), icon: Percent, iconColor: "text-amber-400", group: tr("Afitsiant huquqlari") },
  // Bron
  { key: "roomBookingEnabled", label: tr("Xona/stol bron qilish"), description: tr("Mijozlar uchun xona va stollarni bron qilish imkoni"), icon: DoorOpen, iconColor: "text-indigo-500", group: tr("Boshqa funksiyalar") },
  // Inventar
  { key: "inventoryLowAlert", label: tr("Ombor ogohlantirish"), description: tr("Mahsulot minimal miqdordan kam qolsa ogohlantirish beradi"), icon: AlertTriangle, iconColor: "text-yellow-500", group: tr("Boshqa funksiyalar") },
];

export default function AdminSettings() {
  const { user, token } = useAuth();
  const venueId = user?.venueId ?? 0;
  const qc = useQueryClient();
  const { toast } = useToast();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  // Push notifications
  const [pushSubbed, setPushSubbed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushSupp, setPushSupp] = useState(true);
  useEffect(() => {
    setPushSupp(isPushSupported());
    isSubscribed().then(setPushSubbed);
  }, []);

  const togglePush = async () => {
    if (!token) return;
    setPushBusy(true);
    try {
      if (pushSubbed) {
        const ok = await unsubscribeFromPush(token);
        if (ok) { setPushSubbed(false); toast({ title: tr("Bildirishnoma o'chirildi") }); }
      } else {
        const ok = await subscribeToPush(token);
        if (ok) { setPushSubbed(true); toast({ title: tr("✅ Bildirishnoma yoqildi") }); }
        else { toast({ title: tr("Brauzer ruxsat bermadi yoki xatolik"), variant: "destructive" }); }
      }
    } catch (e: any) {
      toast({ title: e.message || tr("Xatolik"), variant: "destructive" });
    } finally {
      setPushBusy(false);
    }
  };

  const sendTestPush = async () => {
    try {
      const r = await fetch("/api/push/test", { method: "POST", headers });
      if (r.ok) toast({ title: tr("Test xabar yuborildi") });
    } catch { /* ignore */ }
  };

  const [tgChatId, setTgChatId] = useState("");
  const [tgBusy, setTgBusy] = useState(false);

  const linkTelegram = async () => {
    if (!token || !tgChatId) return;
    setTgBusy(true);
    try {
      const r = await fetch("/api/user/telegram/link", {
        method: "POST",
        headers,
        body: JSON.stringify({ chatId: Number(tgChatId) }),
      });
      if (r.ok) toast({ title: tr("✅ Telegram bog'landi") });
      else { const d = await r.json(); toast({ title: d.detail || tr("Xatolik"), variant: "destructive" }); }
    } catch { toast({ title: tr("Xatolik"), variant: "destructive" }); }
    finally { setTgBusy(false); }
  };

  const { data: settings, isLoading } = useQuery<VenueSettings>({
    queryKey: ["venue-settings", venueId],
    enabled: !!venueId && !!token,
    queryFn: async () => {
      const r = await fetch(`/api/venues/${venueId}/settings`, { headers });
      if (!r.ok) throw new Error(tr("Failed"));
      return r.json();
    },
  });

  const updateSetting = useMutation({
    mutationFn: async (patch: Partial<VenueSettings>) => {
      const r = await fetch(`/api/venues/${venueId}/settings`, {
        method: "PATCH", headers, body: JSON.stringify(patch),
      });
      if (!r.ok) throw new Error(tr("Failed"));
      return r.json();
    },
    onSuccess: (data) => {
      qc.setQueryData(["venue-settings", venueId], data);
      toast({ title: tr("Saqlandi") });
    },
    onError: () => toast({ title: tr("Xatolik"), variant: "destructive" }),
  });

  const [serviceText, setServiceText] = useState<string | null>(null); // null: hali o'zgartirilmagan
  const percentText = (serviceText ?? String(settings?.servicePercent ?? 0)).trim().replace(",", ".");
  const percent = Number(percentText);
  const percentOk = /^\d{1,3}(\.\d{1,2})?$/.test(percentText) && percent <= 100;

  const toggle = (key: SettingItem["key"]) => {
    if (!settings) return;
    updateSetting.mutate({ [key]: !settings[key] });
  };

  // Gruppalash
  const groups = SETTINGS_CONFIG.reduce((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {} as Record<string, SettingItem[]>);

  const enabledCount = settings ? SETTINGS_CONFIG.filter((i) => settings[i.key]).length : 0;
  const totalCount = SETTINGS_CONFIG.length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
            <Settings2 className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
            {tr("Funksiyalar")}
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            {tr("Tizim funksiyalarini yoqish/o'chirish")}
          </p>
        </div>
        <Badge variant="outline" className="text-xs border-border shrink-0">
          {tr("{0}/{1} faol", enabledCount, totalCount)}
        </Badge>
      </div>

      {isLoading ? (
        <div className="text-muted-foreground text-center py-16">{tr("Yuklanmoqda...")}</div>
      ) : !settings ? (
        <div className="text-muted-foreground text-center py-16">{tr("Sozlamalar topilmadi")}</div>
      ) : (
        <div className="gap-6 space-y-6 xl:columns-2 [&>*]:break-inside-avoid">
          {/* Push bildirishnomalar */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
              <Bell className="h-4 w-4 text-muted-foreground" />
              <h2 className="font-semibold text-foreground text-sm">{tr("Telefonga bildirishnoma")}</h2>
            </div>
            <div className="px-4 sm:px-5 py-4">
              {!pushSupp ? (
                <p className="text-sm text-muted-foreground">{tr("Brauzer push bildirishnomalarni qo'llab-quvvatlamaydi. Chrome, Firefox yoki Safari (iOS 16.4+) ishlating.")}</p>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className={`shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center ${pushSubbed ? "bg-green-500/10" : "bg-muted"}`}>
                      {pushSubbed ? <Bell className="h-5 w-5 text-green-500" /> : <BellOff className="h-5 w-5 text-muted-foreground" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground text-sm">{tr("Yangi sotuv bildirishnomasi")}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{tr("Har bir yangi sotuv bo'lganda telefoningizga push xabar keladi")}</p>
                    </div>
                    <Switch
                      checked={pushSubbed}
                      onCheckedChange={togglePush}
                      disabled={pushBusy}
                      className="data-[state=checked]:bg-primary shrink-0"
                    />
                  </div>
                  {pushSubbed && (
                    <div className="flex items-center gap-2 pt-2 border-t border-border">
                      <Button size="sm" variant="outline" onClick={sendTestPush}>
                        <Bell className="h-3.5 w-3.5 mr-1.5" />{" "}{tr("Test xabar yuborish")}
                      </Button>
                      <span className="text-xs text-muted-foreground">{tr("— ishlayotganini sinab ko'rish uchun")}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <TelegramBotTab venueId={venueId} cafe />

          {/* Telegram bildirishnoma */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
              <Send className="h-4 w-4 text-muted-foreground" />
              <h2 className="font-semibold text-foreground text-sm">{tr("Telegram bildirishnoma")}</h2>
            </div>
            <div className="px-4 sm:px-5 py-4 space-y-3">
              <p className="text-xs text-muted-foreground">{tr("Botga")}{" "}<code className="text-primary bg-muted px-1 rounded">{tr("/myid")}</code>{" "}{tr("yozib olingan ID ni kiriting:")}</p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={tgChatId}
                  onChange={(e) => setTgChatId(e.target.value)}
                  placeholder={tr("Chat ID")}
                  className="flex-1 bg-muted border border-input rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                />
                <Button size="sm" onClick={linkTelegram} disabled={tgBusy || !tgChatId}>
                  <Send className="h-3.5 w-3.5 mr-1.5" />{" "}{tr("Bog'lash")}
                </Button>
              </div>
            </div>
          </div>

          {/* Xizmat haqi */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
              <Percent className="h-4 w-4 text-muted-foreground" />
              <h2 className="font-semibold text-foreground text-sm">{tr("Xizmat haqi")}</h2>
            </div>
            <form
              className="px-4 sm:px-5 py-4 space-y-3"
              onSubmit={(e) => { e.preventDefault(); if (percentOk) updateSetting.mutate({ servicePercent: percent }, { onSuccess: () => setServiceText(null) }); }}
            >
              <label htmlFor="service-percent" className="block text-sm text-muted-foreground">
                {tr("Stolga yozilgan hisobga avtomatik qo'shiladi, chekda alohida ko'rinadi. Olib ketish va yetkazib berishga qo'shilmaydi. 0 bo'lsa olinmaydi.")}
              </label>
              <div className="flex items-center gap-2">
                <Input id="service-percent" inputMode="decimal" className="w-28" value={serviceText ?? String(settings.servicePercent)} onChange={(e) => setServiceText(e.target.value)} />
                <span className="text-foreground">%</span>
                <Button type="submit" size="sm" disabled={!percentOk || percent === settings.servicePercent || updateSetting.isPending}>{tr("Saqlash")}</Button>
              </div>
              {!percentOk && <p className="text-xs text-red-500">{tr("0 dan 100 gacha son yozing, masalan 10 yoki 12,5")}</p>}
              <p className="text-xs text-muted-foreground">{tr("Foiz o'zgarsa, faqat yangi buyurtmalarga ta'sir qiladi. Hozir ochiq hisoblar eski foizda qoladi.")}</p>
            </form>
          </div>

          {Object.entries(groups).map(([groupName, items]) => {
            const groupIcon = groupName === tr("Chek sozlamalari") ? QrCode
              : groupName === tr("Kassir huquqlari") ? ShieldCheck
              : groupName === tr("Afitsiant huquqlari") ? UserCog
              : groupName === tr("Buyurtma sozlamalari") ? Globe
              : Settings2;
            const GroupIcon = groupIcon;

            return (
              <div key={groupName} className="bg-card border border-border rounded-2xl overflow-hidden">
                {/* Group header */}
                <div className="px-4 sm:px-5 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
                  <GroupIcon className="h-4 w-4 text-muted-foreground" />
                  <h2 className="font-semibold text-foreground text-sm">{groupName}</h2>
                  <Badge variant="outline" className="ml-auto text-[10px] border-border">
                    {items.filter((i) => settings[i.key]).length}/{items.length}
                  </Badge>
                </div>

                {/* Items */}
                <div className="divide-y divide-border">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const enabled = settings[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 sm:py-4 hover:bg-muted/20 transition-colors"
                      >
                        <div className={`shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center ${enabled ? "bg-primary/10" : "bg-muted"}`}>
                          <Icon className={`h-4 w-4 sm:h-5 sm:w-5 ${enabled ? item.iconColor : "text-muted-foreground"}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-foreground text-sm sm:text-base">{item.label}</p>
                          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">{item.description}</p>
                        </div>
                        <Switch
                          checked={enabled}
                          onCheckedChange={() => toggle(item.key)}
                          disabled={updateSetting.isPending}
                          className="data-[state=checked]:bg-primary shrink-0"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

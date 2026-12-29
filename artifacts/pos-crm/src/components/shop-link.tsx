import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Copy, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { tr } from "@/lib/i18n";

/** Mijozlarga beriladigan sahifa: yoqish, havola va QR kod. */
export function ShopLink({ venueId, isAdmin, cafe }: { venueId: number; isAdmin: boolean; cafe?: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const live = useLive();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const url = `${location.origin}/shop/${venueId}`;
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  useEffect(() => {
    apiFetch<{ onlineOrdersEnabled: boolean }>(`/api/venues/${venueId}/settings`).then(s => setEnabled(s.onlineOrdersEnabled)).catch(() => {});
  }, [venueId, live]);
  if (enabled === null) return null;

  const toggle = async (value: boolean) => {
    setSaving(true);
    try {
      await apiFetch(`/api/venues/${venueId}/settings`, { method: "PATCH", body: JSON.stringify({ onlineOrdersEnabled: value }) });
      setEnabled(value);
      qc.invalidateQueries({ queryKey: ["venue-settings"] }); // yon menyudagi bo'limlar shunga qarab chiqadi
      toast({ title: value ? tr("Buyurtma sahifasi ochildi") : tr("Buyurtma sahifasi yopildi") });
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };
  const copy = () => navigator.clipboard.writeText(url).then(() => toast({ title: tr("Havola nusxalandi") }), () => toast({ title: tr("Nusxalab bo'lmadi"), description: url, variant: "destructive" }));

  return (
    <Card><CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
      <label className="flex min-w-0 flex-1 basis-72 items-center gap-3">
        <Switch checked={enabled} disabled={!isAdmin || saving} onCheckedChange={toggle} aria-label={tr("Onlayn buyurtma qabul qilish")} />
        <span className="min-w-0">
          <span className="block text-sm font-medium">{enabled ? tr("Mijozlar onlayn buyurtma bera oladi") : tr("Onlayn buyurtma yopiq")}</span>
          <span className="block text-xs text-muted-foreground">
            {!enabled ? (isAdmin ? tr("Yoqsangiz, {0} havolani ochgan har kimga ko'rinadi", cafe ? tr("menyu va narxlar") : tr("mahsulotlar va sotuv narxlari")) : tr("Uni admin yoqadi"))
              : local ? tr("Bu havola faqat shu kompyuterda ochiladi. Mijozga beradigan havolani saytning o'z manzilidan kirib oling") : tr("Havolani mijozlarga yuboring yoki QR kodni ko'rinadigan joyga iling")}
          </span>
        </span>
      </label>
      {enabled && (
        <div className="flex flex-wrap items-center gap-2">
          <a href={url} target="_blank" rel="noreferrer" className="break-all text-sm text-primary underline">{url}</a>
          <Button size="sm" variant="outline" onClick={copy}><Copy className="mr-1 h-4 w-4" />{" "}{tr("Nusxalash")}</Button>
          <Button size="sm" variant="outline" onClick={() => QRCode.toDataURL(url, { width: 640, margin: 2 }).then(setQr)}><QrCode className="mr-1 h-4 w-4" />{" "}{tr("QR kod")}</Button>
        </div>
      )}
      <Dialog open={!!qr} onOpenChange={o => { if (!o) setQr(null); }}>
        <DialogContent className="max-w-xs">
          <DialogTitle>{tr("Buyurtma uchun QR kod")}</DialogTitle>
          <DialogDescription>{tr("Mijoz telefon kamerasi bilan skanerlasa, buyurtma sahifasi ochiladi.")}</DialogDescription>
          {qr && <img src={qr} alt={tr("Buyurtma sahifasi QR kodi")} className="w-full rounded-lg bg-white" />}
          {qr && <Button asChild><a href={qr} download="buyurtma-qr.png">{tr("Yuklab olish")}</a></Button>}
        </DialogContent>
      </Dialog>
    </CardContent></Card>
  );
}

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Lock } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/i18n";

type Status = { state: "none" | "active" | "expiring" | "grace" | "closed"; endDate: string | null; closesAt: string | null; isTrial: boolean };
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ru-RU") : "");
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }) : "");

/** Obuna tugashiga oz qolganini admin ko'radi, yopilganini esa hamma hodim. */
export function SubscriptionBanner() {
  const { user } = useAuth();
  const venueId = user?.role === "owner" || user?.role === "supplier" ? null : user?.venueId;
  const { data } = useQuery({
    queryKey: ["subscription-status", venueId],
    enabled: !!venueId,
    refetchInterval: 5 * 60_000,
    queryFn: () => apiFetch<Status>(`/api/venues/${venueId}/subscription/status`),
  });
  const isAdmin = user?.role === "admin" || user?.role === "shop_admin";
  if (!venueId || !data || data.state === "none" || (data.state === "active" && !data.isTrial) || (data.state !== "closed" && !isAdmin)) return null;
  const closed = data.state === "closed", Icon = closed ? Lock : AlertTriangle;
  return (
    <div role="status" className={`flex shrink-0 items-center gap-3 border-b px-4 py-2 text-sm md:px-6 ${closed || data.state === "grace" ? "border-red-500/30 bg-red-500/10" : "border-amber-500/30 bg-amber-500/10"}`}>
      <Icon className={`h-4 w-4 shrink-0 ${closed || data.state === "grace" ? "text-red-500" : "text-amber-500"}`} />
      <p>
        {data.isTrial ? (closed ? tr("Bepul demo muddati tugagan, hozir faqat ko'rish mumkin. Ma'lumotlaringiz saqlanadi: tarif tanlasangiz, hammasi joyida davom etadi.")
          : data.state === "grace" ? tr("Bepul demo {0} kuni tugadi. Tarif tanlanmasa, {1} soat {2} dan keyin faqat ko'rish mumkin bo'ladi.", date(data.endDate), date(data.closesAt), time(data.closesAt))
          : tr("Bepul demo: {0} kun qoldi ({1} gacha). Hamma imkoniyat ochiq.", Math.ceil((new Date(data.endDate!).getTime() - Date.now()) / 86_400_000), date(data.endDate)))
          : closed ? tr("Obuna muddati tugagan, hozir faqat ko'rish mumkin. Ma'lumotlaringiz saqlanadi: to'lov qilinsa, hammasi joyida davom etadi.")
          : data.state === "grace" ? tr("Obuna {0} kuni tugadi. To'lov qilinmasa, {1} soat {2} dan keyin faqat ko'rish mumkin bo'ladi.", date(data.endDate), date(data.closesAt), time(data.closesAt))
          : tr("Obuna {0} kuni tugaydi. Ish to'xtamasligi uchun to'lovni oldindan qiling.", date(data.endDate))}
      </p>
    </div>
  );
}

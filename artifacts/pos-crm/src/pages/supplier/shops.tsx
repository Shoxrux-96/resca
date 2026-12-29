import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { Instagram, Map, MapPin, Phone, Search, Send, Store } from "lucide-react";
import { VENUE_TYPES } from "../retail/settings";
import type { Shop } from "../retail/waybill-dialog";
import { tr } from "@/lib/i18n";

const link = "text-primary hover:underline";
/** "@nom", "t.me/nom" yoki to'liq havola → foydalanuvchi nomi. */
const handle = (v: string) => v.trim().replace(/\/+$/, "").split("/").pop()!.replace(/^@/, "").split("?")[0];

function Line({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 break-words">
        <div className="text-xs text-muted-foreground">{label}</div>
        {children || <span className="text-muted-foreground">{tr("Kiritilmagan")}</span>}
      </div>
    </div>
  );
}

export default function SupplierShops() {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const live = useLive();
  useEffect(() => {
    apiFetch<Shop[]>("/api/supplier/shops").then(s => { setShops(s); setError(""); }).catch((err: Error) => setError(err.message || tr("Korxonalar yuklanmadi")));
  }, [live]);

  if (error) return <Card  ><CardContent className="p-8 text-center text-red-500">{error}</CardContent></Card>;
  if (!shops) return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" /></div>;

  const q = search.trim().toLowerCase();
  const shown = shops.filter(s => [s.name, s.phone, s.address, s.area].some(v => v?.toLowerCase().includes(q)));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Store className="h-6 w-6" />{" "}{tr("Korxonalarim")}</h1>
        <p className="text-sm text-muted-foreground">{tr("Sizni ta'minotchi qilib qo'shgan korxonalar: {0} ta", shops.length)}</p>
      </div>
      {shops.length > 0 && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label={tr("Korxona izlash")} placeholder={tr("Nomi, telefoni yoki manzili bo'yicha izlang...")} value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
      )}
      {!shown.length && (
        <Card><CardContent className="py-10 text-center text-muted-foreground">
          {shops.length ? tr("Korxona topilmadi") : tr("Sizni hali birorta korxona ta'minotchi qilib qo'shmagan")}
        </CardContent></Card>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {shown.map(s => (
          <Card key={s.venueId}><CardContent className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              {s.logoUrl ? <img src={s.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Store className="h-5 w-5" /></div>}
              <div className="min-w-0">
                <h2 className="break-words font-bold">{s.name}</h2>
                {s.type && <p className="text-xs text-muted-foreground">{VENUE_TYPES[s.type] ?? s.type}</p>}
              </div>
            </div>
            <div className="space-y-3 border-t pt-4 text-sm">
              <Line icon={Phone} label={tr("Telefon")}>{s.phone && s.phone.split(/[,;]/).filter(p => p.trim()).map(p => (
                <a key={p} href={`tel:${p.replace(/[^\d+]/g, "")}`} className={`block ${link}`}>{p.trim()}</a>
              ))}</Line>
              <Line icon={MapPin} label={tr("Manzil")}>{(s.address || s.area) && <>{s.address && <div>{s.address}</div>}{s.area && <div className={s.address ? "text-muted-foreground" : ""}>{s.area}</div>}</>}</Line>
              <Line icon={Map} label={tr("Lokatsiya")}>{s.latitude != null && s.longitude != null && (
                <a href={`https://www.google.com/maps?q=${s.latitude},${s.longitude}`} target="_blank" rel="noreferrer" className={link}>{tr("Xaritada ochish")}</a>
              )}</Line>
              {s.telegram && <Line icon={Send} label={tr("Telegram")}><a href={`https://t.me/${encodeURIComponent(handle(s.telegram))}`} target="_blank" rel="noreferrer" className={link}>@{handle(s.telegram)}</a></Line>}
              {s.instagram && <Line icon={Instagram} label={tr("Instagram")}><a href={`https://instagram.com/${encodeURIComponent(handle(s.instagram))}`} target="_blank" rel="noreferrer" className={link}>@{handle(s.instagram)}</a></Line>}
            </div>
          </CardContent></Card>
        ))}
      </div>
    </div>
  );
}

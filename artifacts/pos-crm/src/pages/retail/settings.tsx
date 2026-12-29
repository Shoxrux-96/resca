import { useState, useEffect, type ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Settings, Plus, Trash2, Copy, Tag, Store, CreditCard, X, RefreshCw, Send } from "lucide-react";
import { apiFetch } from "@/lib/api";
import TariffTab from "./tariff-tab";
import TelegramBotTab from "@/components/telegram-bot-tab";
import { tr, place } from "@/lib/i18n";

type VenueDetail = {
  id: number;
  name: string;
  vertical: string;
  type: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  telegram: string | null;
  facebook: string | null;
  inn: string | null;
  region: string | null;
  district: string | null;
  mahalla: string | null;
  latitude: number | null;
  longitude: number | null;
  telegramBotConnected: boolean;
  admins: { name: string; phone: string | null }[];
  createdAt: string;
};

export const VENUE_TYPES: Record<string, string> = {
  supermarket: tr("Supermarket"), grocery: tr("Do'kon"), minimarket: tr("Minimarket"),
  cafe: tr("Kafe"), restaurant: tr("Restoran"), fastfood: tr("Fastfood"),
};

type PromoCode = {
  id: number;
  code: string;
  discountPercent: number;
  discountAmount: number;
  minOrder: number;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
  description: string | null;
  createdAt: string;
};

function fmt(n: number) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n);
}

function generateCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export default function RetailSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [venue, setVenue] = useState<VenueDetail | null>(null);
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"info" | "promo" | "bot" | "tariff">("info");
  const [showPromoForm, setShowPromoForm] = useState(false);
  const [promoForm, setPromoForm] = useState({
    code: "", discountPercent: "", discountAmount: "", minOrder: "", maxUses: "",
    startDate: "", endDate: "", description: "",
  });
  const [promoSaving, setPromoSaving] = useState(false);

  useEffect(() => {
    if (!venueId) return;
    Promise.all([
      apiFetch<VenueDetail>(`/api/venues/${venueId}/detail`).catch(() => null),
      apiFetch<PromoCode[]>(`/api/venues/${venueId}/promo-codes`).catch(() => []),
    ]).then(([v, p]) => {
      setVenue(v);
      setPromos(p || []);
    }).finally(() => setLoading(false));
  }, [venueId]);

  const resetPromoForm = () => {
    setPromoForm({ code: "", discountPercent: "", discountAmount: "", minOrder: "", maxUses: "", startDate: "", endDate: "", description: "" });
    setShowPromoForm(false);
  };

  const handlePromoSave = async () => {
    if (!venueId || (!promoForm.discountPercent && !promoForm.discountAmount)) return;
    setPromoSaving(true);
    try {
      const created = await apiFetch<PromoCode>(`/api/venues/${venueId}/promo-codes`, {
        method: "POST",
        body: JSON.stringify({
          code: promoForm.code || generateCode(),
          discountPercent: parseFloat(promoForm.discountPercent) || 0,
          discountAmount: parseFloat(promoForm.discountAmount) || 0,
          minOrder: parseFloat(promoForm.minOrder) || 0,
          maxUses: parseInt(promoForm.maxUses) || 0,
          startDate: promoForm.startDate || null,
          endDate: promoForm.endDate || null,
          description: promoForm.description || null,
        }),
      });
      setPromos(prev => [created, ...prev]);
      toast({ title: tr("Promo kod yaratildi"), description: created.code });
      resetPromoForm();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    } finally {
      setPromoSaving(false);
    }
  };

  const togglePromo = async (id: number) => {
    if (!venueId) return;
    try {
      const updated = await apiFetch<PromoCode>(`/api/venues/${venueId}/promo-codes/${id}/toggle`, { method: "PATCH" });
      setPromos(prev => prev.map(p => p.id === id ? updated : p));
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    }
  };

  const deletePromo = async (id: number) => {
    if (!venueId || !confirm(tr("Promo kodni o'chirmoqchimisiz?"))) return;
    try {
      await apiFetch(`/api/venues/${venueId}/promo-codes/${id}`, { method: "DELETE" });
      setPromos(prev => prev.filter(p => p.id !== id));
      toast({ title: tr("Promo kod o'chirildi") });
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    toast({ title: tr("Nusxalandi"), description: code });
  };

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  const coords = venue?.latitude != null && venue?.longitude != null ? `${venue.latitude}, ${venue.longitude}` : null;
  const created = venue ? new Date(venue.createdAt) : null;
  const venueSections: { title: string; items: { label: string; value: ReactNode }[] }[] = !venue ? [] : [
    {
      title: tr("Asosiy"),
      items: [
        { label: tr("Nomi"), value: venue.name },
        { label: tr("Yo'nalish"), value: venue.vertical === "retail" ? tr("Do'kon (Retail)") : "HoReCa" },
        { label: tr("Turi"), value: VENUE_TYPES[venue.type] ?? venue.type },
        { label: tr("INN (STIR)"), value: venue.inn },
        { label: tr("Qo'shilgan"), value: created && `${String(created.getDate()).padStart(2, "0")}.${String(created.getMonth() + 1).padStart(2, "0")}.${created.getFullYear()}` },
      ],
    },
    {
      title: tr("Manzil"),
      items: [
        { label: tr("Viloyat"), value: place(venue.region) },
        { label: tr("Tuman"), value: venue.district },
        { label: tr("Mahalla"), value: venue.mahalla },
        { label: tr("Manzil"), value: venue.address },
        {
          label: tr("Lokatsiya"),
          value: coords && (
            <a href={`https://www.google.com/maps?q=${venue.latitude},${venue.longitude}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">
              {tr("{0} (xaritada ochish)", coords)}
            </a>
          ),
        },
      ],
    },
    {
      title: tr("Aloqa"),
      items: [
        { label: tr("Telefon"), value: venue.phone },
        { label: tr("Email"), value: venue.email },
        { label: tr("Instagram"), value: venue.instagram },
        { label: tr("Telegram"), value: venue.telegram },
        { label: tr("Facebook"), value: venue.facebook },
        { label: tr("Telegram bot"), value: venue.telegramBotConnected ? tr("Token kiritilgan") : null },
      ],
    },
    {
      title: tr("Administrator"),
      items: venue.admins.length > 0
        ? venue.admins.flatMap(a => [
            { label: tr("Ismi"), value: a.name },
            { label: tr("Telefon (login)"), value: a.phone },
          ])
        : [{ label: tr("Administrator"), value: null }],
    },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <Settings className="h-6 w-6" />{" "}{tr("Do'kon sozlamalari")}
      </h1>

      <div className="flex gap-1 border-b overflow-x-auto" role="tablist">
        {([
          ["info", tr("Do'kon ma'lumotlari"), Store],
          ["promo", tr("Promo kodlar va aksiyalar"), Tag],
          ["bot", tr("Telegram bot"), Send],
          ["tariff", tr("Tarif reja"), CreditCard],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 whitespace-nowrap px-4 py-2 border-b-2 text-sm font-medium ${tab === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === "bot" && venueId && <TelegramBotTab venueId={venueId} />}
      {tab === "tariff" && venueId && <TariffTab venueId={venueId} />}

      {/* Venue Info */}
      {tab === "info" && !venue && (
        <Card><CardContent className="p-8 text-center text-muted-foreground">{tr("Do'kon ma'lumotlarini yuklab bo'lmadi")}</CardContent></Card>
      )}
      {tab === "info" && venue && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2"><Store className="h-5 w-5" />{" "}{tr("Do'kon ma'lumotlari")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4 mb-6">
              <div className="h-20 w-20 shrink-0 rounded-xl border bg-muted flex items-center justify-center overflow-hidden">
                {venue.logoUrl
                  ? <img src={venue.logoUrl} alt={tr("Do'kon logosi")} className="h-full w-full object-cover" />
                  : <Store className="h-8 w-8 text-muted-foreground" />}
              </div>
              <div className="min-w-0">
                <div className="text-xl font-bold break-words">{venue.name}</div>
                {!venue.logoUrl && <div className="text-sm text-muted-foreground">{tr("Logo kiritilmagan")}</div>}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
              {venueSections.map(section => (
                <section key={section.title}>
                  <h3 className="font-semibold mb-1">{section.title}</h3>
                  <dl>
                    {section.items.map((item, i) => (
                      <div key={i} className="flex justify-between gap-4 py-2 border-b border-dashed text-sm">
                        <dt className="text-muted-foreground shrink-0">{item.label}</dt>
                        <dd className={`text-right min-w-0 break-words ${item.value ? "font-medium" : "text-muted-foreground"}`}>{item.value || tr("Kiritilmagan")}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Promo Codes */}
      {tab === "promo" && <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2"><Tag className="h-5 w-5" />{" "}{tr("Promo kodlar va aksiyalar")}</CardTitle>
            <Button size="sm" onClick={() => setShowPromoForm(true)}>
              <Plus className="h-4 w-4 mr-1" />{" "}{tr("Yaratish")}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {showPromoForm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center">
              <div className="absolute inset-0 bg-black/60" onClick={resetPromoForm} />
              <div className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md mx-4">
                <div className="flex items-center justify-between p-4 border-b">
                  <h3 className="font-bold text-lg">{tr("Yangi promo kod")}</h3>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={resetPromoForm}><X className="h-4 w-4" /></Button>
                </div>
                <div className="p-4 space-y-3">
                  <div>
                    <label className="text-sm font-medium mb-1 block">{tr("Promo kod")}</label>
                    <div className="flex gap-2">
                      <Input value={promoForm.code} onChange={e => setPromoForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder={tr("Avtomatik generatsiya")} className="bg-input border-input font-mono" />
                      <Button size="icon" variant="outline" onClick={() => setPromoForm(f => ({ ...f, code: generateCode() }))}><RefreshCw className="h-4 w-4" /></Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-sm font-medium mb-1 block">{tr("Chegirma %")}</label>
                      <Input type="number" value={promoForm.discountPercent} onChange={e => setPromoForm(f => ({ ...f, discountPercent: e.target.value, discountAmount: "" }))} placeholder="10" className="bg-input border-input" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-1 block">{tr("yoki so'mda")}</label>
                      <Input type="number" value={promoForm.discountAmount} onChange={e => setPromoForm(f => ({ ...f, discountAmount: e.target.value, discountPercent: "" }))} placeholder="5000" className="bg-input border-input" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-sm font-medium mb-1 block">{tr("Min. buyurtma")}</label>
                      <Input type="number" value={promoForm.minOrder} onChange={e => setPromoForm(f => ({ ...f, minOrder: e.target.value }))} placeholder="0" className="bg-input border-input" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-1 block">{tr("Maks. foydalanish")}</label>
                      <Input type="number" value={promoForm.maxUses} onChange={e => setPromoForm(f => ({ ...f, maxUses: e.target.value }))} placeholder={tr("0 = cheksiz")} className="bg-input border-input" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-sm font-medium mb-1 block">{tr("Boshlanish")}</label>
                      <Input type="date" value={promoForm.startDate} onChange={e => setPromoForm(f => ({ ...f, startDate: e.target.value }))} className="bg-input border-input" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-1 block">{tr("Tugash")}</label>
                      <Input type="date" value={promoForm.endDate} onChange={e => setPromoForm(f => ({ ...f, endDate: e.target.value }))} className="bg-input border-input" />
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">{tr("Izoh")}</label>
                    <Input value={promoForm.description} onChange={e => setPromoForm(f => ({ ...f, description: e.target.value }))} placeholder={tr("Aksiya tavsifi...")} className="bg-input border-input" />
                  </div>
                  <Button onClick={handlePromoSave} className="w-full bg-primary hover:bg-primary/90" disabled={promoSaving || (!promoForm.discountPercent && !promoForm.discountAmount)}>
                    {promoSaving ? tr("Saqlanmoqda...") : tr("Yaratish")}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {promos.length === 0 ? (
            <div className="text-center text-muted-foreground py-6">{tr("Promo kodlar yo'q")}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-3 font-medium">{tr("Kod")}</th>
                    <th className="text-left p-3 font-medium">{tr("Chegirma")}</th>
                    <th className="text-left p-3 font-medium">{tr("Muddat")}</th>
                    <th className="text-center p-3 font-medium">{tr("Foydalanish")}</th>
                    <th className="text-center p-3 font-medium">{tr("Holat")}</th>
                    <th className="text-right p-3 font-medium">{tr("Amallar")}</th>
                  </tr>
                </thead>
                <tbody>
                  {promos.map(p => (
                    <tr key={p.id} className="border-b hover:bg-muted/30">
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-primary">{p.code}</span>
                          <button onClick={() => copyCode(p.code)} className="text-muted-foreground hover:text-foreground"><Copy className="h-3 w-3" /></button>
                        </div>
                        {p.description && <div className="text-xs text-muted-foreground mt-0.5">{p.description}</div>}
                      </td>
                      <td className="p-3">
                        {p.discountPercent > 0 && <span className="text-green-600 font-medium">{p.discountPercent}%</span>}
                        {p.discountPercent > 0 && p.discountAmount > 0 && " + "}
                        {p.discountAmount > 0 && <span className="font-medium">{tr("{0} so'm", fmt(p.discountAmount))}</span>}
                        {p.minOrder > 0 && <div className="text-xs text-muted-foreground">{tr("min: {0}", fmt(p.minOrder))}</div>}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {p.startDate && <div>{p.startDate}</div>}
                        {p.endDate && <div>→ {p.endDate}</div>}
                        {!p.startDate && !p.endDate && tr("Cheksiz")}
                      </td>
                      <td className="p-3 text-center">
                        <span className="font-medium">{p.usedCount}</span>
                        {p.maxUses > 0 && <span className="text-muted-foreground"> / {p.maxUses}</span>}
                      </td>
                      <td className="p-3 text-center">
                        <button onClick={() => togglePromo(p.id)} className={`text-xs px-2 py-0.5 rounded-full font-medium ${p.isActive ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>
                          {p.isActive ? tr("Faol") : tr("Nofaol")}
                        </button>
                      </td>
                      <td className="p-3 text-right">
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => deletePromo(p.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>}
    </div>
  );
}

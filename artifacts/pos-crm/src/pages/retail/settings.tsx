import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Settings, Save } from "lucide-react";

function getToken(): string | null {
  try {
    const stored = localStorage.getItem("restoCrm_auth");
    if (stored) return JSON.parse(stored).token ?? null;
  } catch {}
  return null;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(init?.headers as Record<string, string> || {}) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (init?.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || await res.text());
  return res.json();
}

type VenueSettings = {
  barcodeRequired: boolean;
  expiryTracking: boolean;
  supplierManagement: boolean;
  priceHistoryEnabled: boolean;
  [key: string]: any;
};

export default function RetailSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [settings, setSettings] = useState<VenueSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!venueId) return;
    apiFetch<VenueSettings>(`/api/venues/${venueId}/settings`)
      .then(setSettings)
      .finally(() => setLoading(false));
  }, [venueId]);

  const handleSave = async () => {
    if (!venueId || !settings) return;
    try {
      await apiFetch(`/api/venues/${venueId}/settings`, {
        method: "PATCH",
        body: JSON.stringify({
          barcodeRequired: settings.barcodeRequired,
          expiryTracking: settings.expiryTracking,
          supplierManagement: settings.supplierManagement,
          priceHistoryEnabled: settings.priceHistoryEnabled,
        }),
      });
      toast({ title: "Sozlamalar saqlandi" });
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const toggle = (key: keyof VenueSettings) => {
    if (!settings) return;
    setSettings({ ...settings, [key]: !settings[key] });
  };

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  const toggleItems = [
    { key: "barcodeRequired" as const, title: "Barcode majburiy", desc: "Mahsulot qo'shishda barcode kiritish talab qilinadi" },
    { key: "expiryTracking" as const, title: "Muddat kuzatuvi", desc: "Mahsulotlarning yaroqlilik muddatini kuzatish" },
    { key: "supplierManagement" as const, title: "Ta'minotchilar", desc: "Ta'minotchilar boshqaruvini yoqish" },
    { key: "priceHistoryEnabled" as const, title: "Narx tarixi", desc: "Narx o'zgarishlarini qayd etish" },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-2xl">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <Settings className="h-6 w-6" /> Do'kon sozlamalari
      </h1>

      <Card>
        <CardHeader>
          <CardTitle>Retail funksiyalar</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {toggleItems.map(item => (
            <div key={item.key} className="flex items-center justify-between p-3 rounded-lg border">
              <div>
                <div className="font-medium">{item.title}</div>
                <div className="text-sm text-muted-foreground">{item.desc}</div>
              </div>
              <button
                onClick={() => toggle(item.key)}
                className={`relative w-11 h-6 rounded-full transition-colors ${settings?.[item.key] ? "bg-primary" : "bg-muted"}`}
              >
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${settings?.[item.key] ? "translate-x-5" : ""}`} />
              </button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Button onClick={handleSave} className="w-full md:w-auto">
        <Save className="h-4 w-4 mr-2" /> Saqlash
      </Button>
    </div>
  );
}

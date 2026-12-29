import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { APP_LINKS_KEY, fetchAppLinks, STORES, type AppLinks } from "@/components/landing/store-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { tr } from "@/lib/i18n";
import { savedToken } from "@/lib/session";

/** Owner: bosh sahifadagi Google Play va App Store belgilari qayerga olib borishi. */
export function AppLinksCard() {
  const { toast } = useToast();
  const client = useQueryClient();
  const { data, isError } = useQuery({ queryKey: APP_LINKS_KEY, queryFn: fetchAppLinks });
  const [form, setForm] = useState<Record<keyof AppLinks, string>>({ googlePlay: "", appStore: "" });
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) setForm({ googlePlay: data.googlePlay ?? "", appStore: data.appStore ?? "" }); }, [data]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const response = await fetch("/api/owner/app-links", {
        method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${savedToken()}` }, body: JSON.stringify(form),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof body?.detail === "string" ? body.detail : tr("Saqlab bo'lmadi"));
      client.setQueryData(APP_LINKS_KEY, body);
      toast({ title: tr("Saqlandi") });
    } catch (error) {
      toast({ title: tr("Xatolik"), description: error instanceof Error ? error.message : "", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="bg-card border-border">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm text-foreground"><Smartphone className="h-4 w-4 text-muted-foreground" />{tr("Mobil ilova havolalari")}</CardTitle>
        <p className="text-sm text-muted-foreground">{tr("Bosh sahifadagi belgilar shu havolalarni ochadi. Bo'sh qoldirilsa, \"Tez kunda\" deb turadi.")}</p>
      </CardHeader>
      <CardContent>
        {isError ? <p className="text-sm text-destructive">{tr("Havolalarni yuklab bo'lmadi. Sahifani yangilang.")}</p> : (
          <form onSubmit={save} className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
            {STORES.map(({ key, name, icon: Icon, example }) => (
              <div key={key} className="space-y-2">
                <Label htmlFor={`app-${key}`} className="flex items-center gap-2"><Icon className="h-4 w-4" aria-hidden />{name}</Label>
                <Input id={`app-${key}`} type="url" inputMode="url" maxLength={500} placeholder={example} value={form[key]} disabled={!data} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />
              </div>
            ))}
            <Button type="submit" disabled={!data || saving}>{saving ? tr("Saqlanmoqda...") : tr("Saqlash")}</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

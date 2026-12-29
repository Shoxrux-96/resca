import { useState } from "react";
import { Briefcase, Calendar, IdCard, KeyRound, Phone, Store, type LucideIcon } from "lucide-react";
import { ChangePasswordDialog } from "@/components/change-password-dialog";
import { localPhone } from "@/components/phone-input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { LANGS, lang, setLanguage, tr } from "@/lib/i18n";
import { roleName } from "@/lib/roles";
import { savedToken } from "@/lib/session";
import { ProfileWork } from "./profile-work";

function since(iso: string) {
  const d = new Date(iso), days = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000));
  return `${d.toLocaleDateString("ru-RU")} ${days ? tr("({0} kun)", days) : tr("(bugun)")}`;
}

/** Profil: do'kon, kafe, ta'minotchi va ega uchun bitta tuzilish. */
export default function ProfilePage() {
  const { user } = useAuth();
  const [password, setPassword] = useState(false);
  if (!user) return null;
  const role = roleName(user.role), phone = user.phone && `+998 ${localPhone(user.phone).replace(/^(\d{2})(\d{3})(\d{2})(\d{2})$/, "$1 $2 $3 $4")}`, name = user.name || phone || role;
  const rows = ([
    [Phone, tr("Telefon raqami (login)"), phone],
    [Briefcase, tr("Lavozimi"), role],
    [Store, tr("Korxona"), user.venueName],
    [Calendar, tr("Tizimda ishlaydi"), user.createdAt && since(user.createdAt)],
    [IdCard, tr("Tizimdagi raqami"), `№ ${user.id}`],
  ] as [LucideIcon, string, string | null | undefined][]).filter(r => r[2]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-2 rounded-2xl bg-primary p-6 text-center text-primary-foreground">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white text-3xl font-extrabold text-[#cc0000]">{(user.name || "?").charAt(0).toUpperCase()}</div>
        <h1 className="break-words text-2xl font-extrabold">{name}</h1>
        <span className="rounded-full bg-white/20 px-4 py-1 text-sm font-bold">{role}</span>
        {user.venueName && <p>{user.venueName}</p>}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <dl className="divide-y divide-border rounded-xl border border-border bg-card">
            {rows.map(([Icon, label, value]) => (
              <div key={label} className="flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
                <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-semibold">{value}</dd></div>
              </div>
            ))}
          </dl>
          <div className="space-y-2 rounded-xl border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">{tr("Til")}</p>
            <div className="flex flex-wrap gap-2">
              {LANGS.map(([code, label]) => <Button key={code} size="sm" aria-pressed={code === lang} variant={code === lang ? "default" : "outline"} onClick={() => { if (code !== lang) setLanguage(code, savedToken()); }}>{label}</Button>)}
            </div>
          </div>
          <Button variant="outline" className="w-full" onClick={() => setPassword(true)}><KeyRound className="mr-2 h-4 w-4" />{tr("Parolni almashtirish")}</Button>
        </div>
        <section className="min-w-0 space-y-3 lg:col-span-3"><ProfileWork /></section>
      </div>
      <ChangePasswordDialog open={password} onOpenChange={setPassword} />
    </div>
  );
}

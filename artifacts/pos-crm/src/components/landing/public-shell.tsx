import { useState } from "react";
import { useLocation } from "wouter";
import { Mail, Menu, Phone, Send, X } from "lucide-react";
import { StoreBadges } from "@/components/landing/store-badges";
import { LanguageSelect } from "@/components/language-select";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/hooks/use-auth";
import { tr } from "@/lib/i18n";
import { ROLE_HOME } from "@/lib/roles";

export const PHONE = "+998999649695", PHONE_TEXT = "+998 99 964 96 95";
export const WRAP = "mx-auto max-w-7xl px-4 sm:px-6";
export const EMAIL = "webtexnogroup@gmail.com";
const LINKS = [
  [tr("Ekranlar"), "/#screens"], [tr("Mobil ilova"), "/#app"], [tr("Yechimlar"), "/#solutions"],
  [tr("Imkoniyatlar"), "/#features"], [tr("Tariflar"), "/pricing"], [tr("Aloqa"), "/contact"],
];

/** Kirgan odamni o'z paneliga, kirmaganni login sahifasiga olib boradi. */
export function useEnter() {
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  return { isAuthenticated, setLocation, enter: () => setLocation(isAuthenticated ? ROLE_HOME[user?.role as string] ?? "/login" : "/login") };
}

/** `onSection` faqat bosh sahifada beriladi: u yerda bo'limga ravon suriladi ("" — tepaga). */
type Props = { onSection?: (id: string) => void };

function useGo(onSection: Props["onSection"]) {
  const [, setLocation] = useLocation();
  return (to: string) => (onSection && to.startsWith("/#") ? onSection(to.slice(2)) : setLocation(to));
}

export function PublicHeader({ onSection }: Props) {
  const [path] = useLocation();
  const { isAuthenticated, enter } = useEnter();
  const [open, setOpen] = useState(false);
  const go = useGo(onSection), enterText = isAuthenticated ? tr("Boshqaruv paneli") : tr("Kirish");
  return (
    <header className="sticky top-0 z-50 border-b border-border/50 bg-background/85 backdrop-blur-md">
      <div className={`${WRAP} flex h-[72px] items-center gap-2`}>
        <button onClick={() => (onSection ? onSection("") : go("/"))} className="mr-auto shrink-0"><img src="/logo.png" alt={tr("Resca POS")} className="h-12 w-auto" /></button>
        <nav className="mr-auto hidden items-center xl:flex">
          {LINKS.map(([label, to]) => <button key={to} onClick={() => go(to)} className={`whitespace-nowrap rounded-lg px-3.5 py-2 font-medium hover:text-foreground ${to === path ? "text-primary" : "text-muted-foreground"}`}>{label}</button>)}
        </nav>
        <LanguageSelect className="text-muted-foreground" />
        <ThemeToggle className="text-muted-foreground" />
        <button onClick={enter} className="hidden rounded-xl bg-primary px-5 py-2.5 font-semibold text-primary-foreground hover:bg-primary/90 sm:block">{enterText}</button>
        <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={tr("Menyu")} className="flex h-11 w-11 items-center justify-center rounded-lg xl:hidden">{open ? <X /> : <Menu />}</button>
      </div>
      {open && (
        <nav className="absolute inset-x-0 top-full flex flex-col border-b border-border bg-background px-4 py-3 shadow-xl sm:px-6 xl:hidden">
          {LINKS.map(([label, to]) => <button key={to} onClick={() => { setOpen(false); go(to); }} className={`py-3 text-left text-lg font-medium ${to === path ? "text-primary" : ""}`}>{label}</button>)}
          <button onClick={enter} className="mt-2 rounded-xl bg-primary px-5 py-3.5 font-semibold text-primary-foreground sm:hidden">{enterText}</button>
        </nav>
      )}
    </header>
  );
}

export function PublicFooter({ onSection }: Props) {
  const go = useGo(onSection);
  return (
    <footer className="border-t border-border/60 bg-card">
      <div className={`${WRAP} flex flex-col gap-8 py-12 md:flex-row md:items-start md:justify-between`}>
        <div><img src="/logo.png" alt={tr("Resca POS")} className="mb-4 h-16 w-auto" /><p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{tr("Restoran, kafe va do'konlar uchun kassa, ombor, hodimlar va hisobotlar. Kompyuterda ham, telefonda ham.")}</p><StoreBadges className="mt-6" /></div>
        <nav className="grid grid-cols-2 gap-x-10 gap-y-3 text-sm text-muted-foreground">{LINKS.map(([label, to]) => <button key={to} onClick={() => go(to)} className="text-left hover:text-foreground">{label}</button>)}</nav>
        <div className="space-y-3 text-sm text-muted-foreground">
          <a href={`tel:${PHONE}`} className="flex items-center gap-2.5 hover:text-foreground"><Phone className="h-4 w-4 text-primary" />{PHONE_TEXT}</a>
          <a href="https://t.me/webtexnogroup" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 hover:text-foreground"><Send className="h-4 w-4 text-primary" />@webtexnogroup</a>
          <a href={`mailto:${EMAIL}`} className="flex items-center gap-2.5 hover:text-foreground"><Mail className="h-4 w-4 text-primary" />{EMAIL}</a>
        </div>
      </div>
      <div className={`${WRAP} flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-border/60 py-5 text-xs text-muted-foreground`}><p>{tr("© 2026 resca.uz. Barcha huquqlar himoyalangan.")}</p><button onClick={() => go("/privacy")} className="underline underline-offset-2 hover:text-foreground">{tr("Maxfiylik siyosati")}</button></div>
    </footer>
  );
}

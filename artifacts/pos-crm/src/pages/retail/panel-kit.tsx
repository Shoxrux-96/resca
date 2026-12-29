import type { ReactNode } from "react";
import { Link } from "wouter";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";

/** Kassir va omborchi panellari uchun umumiy qismlar. */
export type Action = { href: string; label: string; icon: LucideIcon };

export function PanelHeader({ title, icon: Icon, actions }: { title: string; icon: LucideIcon; actions: Action[] }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Icon className="h-6 w-6" /> {title}</h1>
        <p className="text-sm text-muted-foreground">{tr("Bugun, {0}", new Date().toLocaleDateString("ru-RU"))}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {actions.map((a, i) => (
          <Button key={a.href} asChild variant={i === 0 ? "default" : "outline"}>
            <Link href={a.href}><a.icon className="mr-2 h-4 w-4" /> {a.label}</Link>
          </Button>
        ))}
      </div>
    </div>
  );
}

export function Stat({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <Card className="min-w-0"><CardContent className="p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-1 text-xl font-bold">{children}</div>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </CardContent></Card>
  );
}

export function Section({ title, link, empty, children }: { title: string; link: { href: string; label: string }; empty: string | null; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Link href={link.href} className="shrink-0 text-sm text-primary hover:underline">{link.label}</Link>
      </div>
      {empty
        ? <p className="rounded-lg border border-border py-8 text-center text-sm text-muted-foreground">{empty}</p>
        : <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full whitespace-nowrap text-sm">{children}</table></div>}
    </section>
  );
}

export function PanelState({ error }: { error: string }) {
  return error
    ? <p className="p-8 text-center text-red-500">{error}</p>
    : <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" /></div>;
}

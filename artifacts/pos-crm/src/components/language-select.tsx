import { Check, Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LANGS, lang, setLanguage, tr } from "@/lib/i18n";
import { savedToken } from "@/lib/session";

/** Til tanlash: hamma sahifaning tepasida turadi. */
export function LanguageSelect({ className = "" }: { className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className={`h-9 gap-1.5 px-2 ${className}`} title={tr("Tilni tanlash")} aria-label={tr("Tilni tanlash")}>
          <Languages className="h-4 w-4" /> <span className="text-xs font-semibold">{LANGS.find(l => l[0] === lang)![2]}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LANGS.map(([code, name]) => (
          <DropdownMenuItem key={code} lang={code === "uz-new" ? "uz" : code} className="gap-2" onSelect={() => { if (code !== lang) setLanguage(code, savedToken()); }}>
            <Check className={`h-4 w-4 ${code === lang ? "" : "invisible"}`} /> {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

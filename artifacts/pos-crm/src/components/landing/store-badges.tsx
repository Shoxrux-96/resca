import { useQuery } from "@tanstack/react-query";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import { tr } from "@/lib/i18n";

export type AppLinks = { googlePlay: string | null; appStore: string | null };
export const APP_LINKS_KEY = ["app-links"];
export async function fetchAppLinks(): Promise<AppLinks> {
  const response = await fetch("/api/public/app-links");
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
export const STORES = [
  { key: "googlePlay", name: "Google Play", icon: FaGooglePlay, example: "https://play.google.com/store/apps/details?id=..." },
  { key: "appStore", name: "App Store", icon: FaApple, example: "https://apps.apple.com/app/id..." },
] as const;

/** Do'kon belgilari. Havolani owner panelida kiritadi; kiritilmaguncha belgi bosilmaydi va "Tez kunda" deb turadi. */
export function StoreBadges({ className = "" }: { className?: string }) {
  const { data } = useQuery({ queryKey: APP_LINKS_KEY, queryFn: fetchAppLinks });
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      {STORES.map(({ key, name, icon: Icon }) => {
        const url = data?.[key];
        const look = "flex min-w-[150px] flex-1 items-center gap-2.5 rounded-xl bg-zinc-950 px-3 sm:min-w-[176px] sm:flex-none sm:gap-3 sm:px-4 py-2.5 text-white ring-1 ring-white/20";
        const content = (
          <>
            <Icon className="h-7 w-7 shrink-0" aria-hidden />
            <span className="text-left leading-tight">
              <span className={`block text-xs text-white/80 ${data ? "" : "invisible"}`}>{url ? tr("Yuklab olish") : tr("Tez kunda")}</span>
              <span className="block whitespace-nowrap text-base font-semibold sm:text-lg">{name}</span>
            </span>
          </>
        );
        return url
          ? <a key={key} href={url} target="_blank" rel="noopener noreferrer" className={`${look} transition-colors hover:bg-zinc-800`}>{content}</a>
          : <div key={key} className={look}>{content}</div>;
      })}
    </div>
  );
}

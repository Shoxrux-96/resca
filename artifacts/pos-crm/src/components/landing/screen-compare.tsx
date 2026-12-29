import { useState } from "react";
import { MoveHorizontal, Moon, Sun } from "lucide-react";
import dashboardDark from "@/assets/landing/dashboard-dark.webp";
import dashboardLight from "@/assets/landing/dashboard-light.webp";
import posDark from "@/assets/landing/pos-dark.webp";
import posLight from "@/assets/landing/pos-light.webp";
import { tr } from "@/lib/i18n";

const SCREENS = [
  { label: tr("Boshqaruv"), light: dashboardLight, dark: dashboardDark, text: tr("Savdo, sof foyda, qarz va kam qolgan mahsulotlar bir qarashda. Kun yoki oy bo'yicha.") },
  { label: tr("Kassa"), light: posLight, dark: posDark, text: tr("Shtrix-kodni skanerlang yoki mahsulotni bosing. Dona, kilogramm va qadoq bitta savatda.") },
];

/** Bitta ekranning kunduzgi va tungi ko'rinishi: chiziqni surib solishtiriladi (sichqoncha, barmoq, klaviatura). */
export function ScreenCompare() {
  const [index, setIndex] = useState(0);
  const [split, setSplit] = useState(50);
  const screen = SCREENS[index];
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-4">
        <div role="tablist" aria-label={tr("Tizim ekranlari")} className="flex rounded-xl border border-border bg-card p-1">
          {SCREENS.map((s, i) => (
            <button key={s.label} role="tab" aria-selected={i === index} onClick={() => setIndex(i)}
              className={`rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors ${i === index ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{s.label}</button>
          ))}
        </div>
        <p className="max-w-xl flex-1 basis-72 text-muted-foreground">{screen.text}</p>
      </div>
      <div data-compare className="relative aspect-[4/3] sm:aspect-[1280/637] overflow-hidden rounded-xl border border-border shadow-2xl sm:rounded-2xl">
        {SCREENS.map((s, i) => (
          <div key={s.label} aria-hidden={i !== index} className={`absolute inset-0 transition-opacity duration-500 ${i === index ? "" : "opacity-0"}`}>
            <img src={s.dark} width={1280} height={637} loading="lazy" alt={tr("{0} ekrani, tungi ko'rinish", s.label)} className="absolute inset-0 h-full w-full object-cover object-left-top" />
            <img src={s.light} width={1280} height={637} loading="lazy" alt={tr("{0} ekrani, kunduzgi ko'rinish", s.label)} className="absolute inset-0 h-full w-full object-cover object-left-top" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
          </div>
        ))}
        <input type="range" min={0} max={100} step={0.5} value={split} onChange={e => setSplit(Number(e.target.value))} aria-label={tr("Kunduzgi va tungi ko'rinishni solishtirish")}
          className="peer absolute inset-0 z-10 h-full w-full cursor-ew-resize touch-pan-y opacity-0" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary peer-focus-visible:w-1" style={{ left: `${split}%` }}>
          <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-white shadow-lg"><MoveHorizontal className="h-5 w-5" /></span>
        </div>
      </div>
      <div className="mt-4 flex justify-between text-sm text-muted-foreground">
        <span className="flex items-center gap-2"><Sun className="h-4 w-4" />{tr("Kunduzgi")}</span>
        <span className="flex items-center gap-2">{tr("Tungi")}<Moon className="h-4 w-4" /></span>
      </div>
    </div>
  );
}

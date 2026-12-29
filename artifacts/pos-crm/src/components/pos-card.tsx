import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/money";
import { tr, trv } from "@/lib/i18n";
import { categoryEmoji, ProductPhoto } from "./product-photo";

/** Kassa sahifasi layout chetidagi bo'shliqsiz, butun balandlikni egallaydi. */
export const POS_PAGE = "-m-3 sm:-m-4 md:-m-6 lg:-m-8 h-[calc(100%+1.5rem)] sm:h-[calc(100%+2rem)] md:h-[calc(100%+3rem)] lg:h-[calc(100%+4rem)] flex flex-col overflow-hidden";
export const POS_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-2.5";

/** Kassadagi mahsulot: chapda kvadrat rasm (yoki kategoriya belgisi), yonida nomi va narxi. */
export function PosCard({ product: p, cafe, count, disabled, children, onClick }: {
  product: { name: string; price: number; category: string; imageUrl?: string | null }; cafe?: boolean;
  /** Savatdagi miqdor */ count?: ReactNode; disabled?: boolean; children?: ReactNode; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} title={p.name}
      className={`group flex items-center gap-3 rounded-2xl border p-2 text-left shadow-sm transition active:scale-[0.98] hover:border-primary/50 hover:shadow-md ${count ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-card"} ${disabled ? "opacity-50" : ""}`}>
      <span className="relative h-20 w-20 shrink-0">
        <span className="block h-full w-full overflow-hidden rounded-xl"><ProductPhoto url={p.imageUrl} category={p.category} cafe={cafe} /></span>
        {count ? <span className="absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground shadow">{count}</span> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">{p.name}</span>
        <span className="mt-1 block text-base font-bold text-primary">{formatMoney(p.price)}</span>
        {children}
      </span>
    </button>
  );
}

/** Savatdagi son: tortiladigan taom bitta hisoblanadi, og'irligi donalarga qo'shilmaydi. */
export const cartCount = (cart: { product: { isScale?: boolean }; quantity: number }[]) => cart.reduce((n, c) => n + (c.product.isScale ? 1 : c.quantity), 0);

/** Tortiladigan taomning og'irligi: 0,35 yoki 0.35, grammgacha. Bo'sh yoki 0 bo'lsa sotib bo'lmaydi. */
export function WeightInput({ value, unit, name, onChange }: { value: number; unit?: string; name: string; onChange: (quantity: number) => void }) {
  const [text, setText] = useState(value ? String(value) : "");
  return (
    <span className="flex items-center gap-1">
      <Input autoFocus={!value} inputMode="decimal" aria-label={tr("{0}: og'irligi", name)} aria-invalid={!value} placeholder="0,000" value={text}
        onChange={e => { const v = e.target.value; if (!/^\d{0,5}([.,]\d{0,3})?$/.test(v)) return; setText(v); onChange(Number(v.replace(",", ".")) || 0); }}
        className={`h-8 w-20 bg-input px-1 text-center text-sm font-bold ${value ? "border-input" : "border-primary"}`} />
      <span className="text-xs text-muted-foreground">{trv(unit || "kg")}</span>
    </span>
  );
}

/** Kategoriya tugmalari; `all` "hammasi" tugmasining yozuvi. */
export function PosCategories({ items, value, cafe, all, onChange }: { items: string[]; value: string | null; cafe?: boolean; all: string; onChange: (category: string | null) => void }) {
  return (
    <div className="flex shrink-0 gap-2 overflow-x-auto pb-1 scrollbar-thin">
      {[null, ...items].map(c => (
        <button key={c ?? ""} type="button" aria-pressed={value === c} onClick={() => onChange(c)}
          className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${value === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-accent"}`}>
          {c === null ? all : <><span aria-hidden>{categoryEmoji(c, cafe)}</span>{trv(c)}</>}
        </button>
      ))}
    </div>
  );
}

/** Oynani almashtirish tugmalari: tor ekranda ro'yxat va savat, kafeda savat va ochiq hisoblar. */
export function PosTabs<T extends string>({ tabs, value, onChange, className = "" }: { tabs: { key: NoInfer<T>; label: string; badge?: ReactNode }[]; value: T; onChange: (key: NoInfer<T>) => void; className?: string }) {
  return (
    <div role="tablist" className={`shrink-0 gap-1 rounded-xl bg-muted p-1 ${className}`}>
      {tabs.map(t => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold transition-colors ${value === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          <span className="truncate">{t.label}</span>
          {t.badge ? <span className="rounded-full bg-primary px-1.5 text-xs font-bold leading-5 text-primary-foreground">{t.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

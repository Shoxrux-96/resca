import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/** Raqamning +998 dan keyingi qismi (ko'pi bilan 9 ta raqam). */
export function localPhone(value: string | null | undefined) {
  const text = (value ?? "").trim();
  const digits = text.replace(/\D/g, "");
  // "+998…" yoki to'liq 12 xonali yozuvda davlat kodi bor; "998123456" esa oddiy 9 xonali raqam bo'lishi mumkin
  const local = text.startsWith("+998") || (digits.length >= 12 && digits.startsWith("998")) ? digits.slice(3) : digits;
  return local.slice(0, 9);
}

export const phoneReady = (value: string | null | undefined) => localPhone(value).length === 9;
/** Bo'sh yoki to'liq: ixtiyoriy telefon maydonlari uchun. */
export const phoneValid = (value: string | null | undefined) => [0, 9].includes(localPhone(value).length);
export const PHONE_ERROR = tr("Telefon raqamda +998 dan keyin 9 ta raqam bo'lsin");

/** Telefon maydoni: +998 doim ko'rinib turadi, faqat qolgan 9 ta raqam yoziladi. onChange'ga "+998…" yoki "" keladi. */
export function PhoneInput({ value, onChange, className, prefixClassName, ...props }: {
  value: string | null | undefined;
  onChange: (phone: string) => void;
  prefixClassName?: string;
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type">) {
  const digits = localPhone(value);
  return (
    <div>
      <div className="flex">
        <span className={cn("inline-flex shrink-0 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm font-medium text-muted-foreground", prefixClassName)}>+998</span>
        <Input
          type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="90 123 45 67" aria-label={tr("Telefon raqam, +998 dan keyingi 9 ta raqam")}
          {...props} value={digits}
          onChange={e => { const next = localPhone(e.target.value); onChange(next ? `+998${next}` : ""); }}
          className={cn("rounded-l-none border-input bg-input text-foreground", className)}
        />
      </div>
      {digits.length > 0 && digits.length < 9 && <p className="mt-1 text-xs text-amber-600">{tr("Yana {0} ta raqam yozing", 9 - digits.length)}</p>}
    </div>
  );
}

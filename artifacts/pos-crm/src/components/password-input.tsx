import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Parol maydoni: ko'z belgisi yozilgan parolni ko'rsatadi yoki yashiradi. */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<typeof Input>, "type">) {
  const [visible, setVisible] = useState(false);
  const label = visible ? tr("Parolni yashirish") : tr("Parolni ko'rsatish");
  return (
    <div className="relative">
      <Input autoComplete="new-password" {...props} type={visible ? "text" : "password"} className={cn("border-input bg-input pr-11 text-foreground", className)} />
      <button type="button" onClick={() => setVisible(v => !v)} aria-label={label} title={label}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground">
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

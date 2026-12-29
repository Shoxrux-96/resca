import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import type { User } from "@workspace/api-client-react";
import { tr } from "@/lib/i18n";

const empty = { current: "", next: "", repeat: "" };

export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
  const { login } = useAuth();
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleOpen = (value: boolean) => {
    onOpenChange(value);
    setForm(empty);
    setError("");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.next.length < 8) return setError(tr("Yangi parol kamida 8 ta belgi bo'lsin"));
    if (form.next !== form.repeat) return setError(tr("Yangi parollar bir xil emas"));
    setSaving(true);
    setError("");
    try {
      const next = await apiFetch<{ user: User; token: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: form.current, newPassword: form.next }),
      });
      login(next.user, next.token); // eski token endi ishlamaydi
      handleOpen(false);
      toast({ title: tr("Parol almashtirildi"), description: tr("Boshqa qurilmalardagi kirishlar bekor qilindi") });
    } catch (err: any) {
      setError(typeof err.message === "string" && err.message ? err.message : tr("Parolni almashtirib bo'lmadi"));
    } finally {
      setSaving(false);
    }
  };

  const fields = [
    { key: "current", label: tr("Joriy parol"), autoComplete: "current-password" },
    { key: "next", label: tr("Yangi parol (kamida 8 ta belgi)"), autoComplete: "new-password" },
    { key: "repeat", label: tr("Yangi parolni takrorlang"), autoComplete: "new-password" },
  ] as const;

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogContent className="bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle>{tr("Parolni almashtirish")}</DialogTitle>
          <DialogDescription>{tr("Boshqa qurilmalarda yangi parol bilan qayta kirish kerak bo'ladi.")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {fields.map(f => (
            <div key={f.key} className="space-y-1">
              <Label htmlFor={`password-${f.key}`}>{f.label}</Label>
              <PasswordInput
                id={`password-${f.key}`}
                required
                maxLength={72}
                autoComplete={f.autoComplete}
                value={form[f.key]}
                onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                
              />
            </div>
          ))}
          {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={saving}>{saving ? tr("Saqlanmoqda...") : tr("Saqlash")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

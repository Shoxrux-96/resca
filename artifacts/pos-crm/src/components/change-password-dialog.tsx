import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";

const empty = { current: "", next: "", repeat: "" };

export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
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
    if (form.next.length < 8) return setError("Yangi parol kamida 8 ta belgi bo'lsin");
    if (form.next !== form.repeat) return setError("Yangi parollar bir xil emas");
    setSaving(true);
    setError("");
    try {
      await apiFetch<void>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: form.current, newPassword: form.next }),
      });
      handleOpen(false);
      toast({ title: "Parol almashtirildi" });
    } catch (err: any) {
      setError(typeof err.message === "string" && err.message ? err.message : "Parolni almashtirib bo'lmadi");
    } finally {
      setSaving(false);
    }
  };

  const fields = [
    { key: "current", label: "Joriy parol", autoComplete: "current-password" },
    { key: "next", label: "Yangi parol (kamida 8 ta belgi)", autoComplete: "new-password" },
    { key: "repeat", label: "Yangi parolni takrorlang", autoComplete: "new-password" },
  ] as const;

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogContent className="bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle>Parolni almashtirish</DialogTitle>
          <DialogDescription>Keyingi kirishda yangi parol kerak bo'ladi.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {fields.map(f => (
            <div key={f.key}>
              <Label htmlFor={`password-${f.key}`}>{f.label}</Label>
              <Input
                id={`password-${f.key}`}
                type="password"
                required
                maxLength={72}
                autoComplete={f.autoComplete}
                value={form[f.key]}
                onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                className="bg-input border-border mt-1"
              />
            </div>
          ))}
          {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={saving}>{saving ? "Saqlanmoqda..." : "Saqlash"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

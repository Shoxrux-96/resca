import { formatMoney } from "@/lib/money";
import { useState } from "react";
import {
  useListCustomers,
  useCreateCustomer,
  useListDebts,
  getListCustomersQueryKey,
  getListDebtsQueryKey,
} from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput, phoneValid, PHONE_ERROR } from "@/components/phone-input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, UsersRound, Phone } from "lucide-react";
import { errorText } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { tr } from "@/lib/i18n";

const fmt = formatMoney;

export default function AdminCustomers() {
  const { user } = useAuth();
  const venueId = user?.venueId ?? 0;
  const { data: customers, isLoading } = useListCustomers(venueId, { query: { enabled: !!venueId, queryKey: getListCustomersQueryKey(venueId) } });
  const { data: debts } = useListDebts(venueId, { query: { enabled: !!venueId, queryKey: getListDebtsQueryKey(venueId) } });
  const createCustomer = useCreateCustomer();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [search, setSearch] = useState("");

  const debtByCustomer = (debts ?? []).reduce<Record<number, number>>((acc, d) => {
    if (d.status !== "paid") {
      acc[d.customerId] = (acc[d.customerId] ?? 0) + (d.remaining ?? d.amount);
    }
    return acc;
  }, {});

  const filtered = (customers ?? []).filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    (c.phone ?? "").includes(search)
  );

  const handleCreate = () => {
    if (!phoneValid(form.phone)) { toast({ title: PHONE_ERROR, variant: "destructive" }); return; }
    createCustomer.mutate(
      { venueId, data: { name: form.name, phone: form.phone || undefined } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListCustomersQueryKey(venueId) });
          setOpen(false);
          setForm({ name: "", phone: "" });
          toast({ title: tr("Mijoz qo'shildi") });
        },
        onError: (e) => toast({ title: tr("Xatolik"), description: errorText(e), variant: "destructive" }),
      }
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{tr("Mijozlar")}</h1>
          <p className="text-muted-foreground mt-1">{tr("{0} ta mijoz", customers?.length ?? 0)}</p>
        </div>
        <Button onClick={() => setOpen(true)} className="bg-primary hover:bg-primary/90">
          <Plus className="h-4 w-4 mr-2" />
          {tr("Yangi Mijoz")}
        </Button>
      </div>

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={tr("Ism yoki telefon bo'yicha qidirish...")}
        className="bg-card border-border text-foreground"
      />

      {isLoading ? (
        <div className="text-muted-foreground">{tr("Yuklanmoqda...")}</div>
      ) : !filtered.length ? (
        <Card className="bg-card border-border">
          <CardContent className="py-16 text-center">
            <UsersRound className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">{tr("Mijoz topilmadi")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((c) => {
            const debt = debtByCustomer[c.id] ?? 0;
            return (
              <Card key={c.id} className="bg-card border-border">
                <CardContent className="py-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center text-sm font-bold text-primary">
                      {c.name.charAt(0)}
                    </div>
                    <div>
                      <p className="font-medium text-foreground">{c.name}</p>
                      {c.phone && (
                        <p className="text-sm text-muted-foreground flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {c.phone}
                        </p>
                      )}
                    </div>
                  </div>
                  {debt > 0 ? (
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">{tr("Qarz")}</p>
                      <p className="text-red-400 font-semibold">{fmt(debt)}</p>
                    </div>
                  ) : (
                    <span className="text-xs text-green-400">{tr("Qarz yo'q")}</span>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>{tr("Yangi Mijoz Qo'shish")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>{tr("Ism")}</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={tr("Mijoz ismi")} className="bg-input border-input mt-1" />
            </div>
            <div>
              <Label>{tr("Telefon (ixtiyoriy)")}</Label>
              <div className="mt-1"><PhoneInput value={form.phone} onChange={(phone) => setForm({ ...form, phone })} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>{tr("Bekor")}</Button>
            <Button onClick={handleCreate} disabled={!form.name || createCustomer.isPending} className="bg-primary hover:bg-primary/90">
              {createCustomer.isPending ? tr("Saqlanmoqda...") : tr("Saqlash")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

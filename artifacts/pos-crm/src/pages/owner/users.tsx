import { useState, useMemo } from "react";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import {
  useListUsers,
  useListVenues,
  getListUsersQueryKey,
  type UserInputRole,
} from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, Users, Search, Pencil, Trash2 } from "lucide-react";
import { TablePagination } from "@/components/table-pagination";
import { PasswordInput } from "@/components/password-input";
import { PhoneInput, localPhone, phoneReady } from "@/components/phone-input";
import { apiFetch } from "@/lib/api";
import { HORECA_ROLES, RETAIL_ROLES, ROLE_NAMES, roleName } from "@/lib/roles";
import { useToast } from "@/hooks/use-toast";
import { tr } from "@/lib/i18n";

type FormState = {
  phone: string;
  password: string;
  name: string;
  role: UserInputRole;
  venueId: string;
};

const emptyForm: FormState = { phone: "", password: "", name: "", role: "admin", venueId: "" };

/** Bir xil nomli lavozim bir xil rangda. */
const ROLE_COLORS: Record<string, string> = {
  owner: "bg-purple-600/20 text-purple-400 border-purple-500/40",
  admin: "bg-blue-600/20 text-blue-400 border-blue-500/40",
  kassir: "bg-yellow-600/20 text-yellow-400 border-yellow-500/40",
  waiter: "bg-green-600/20 text-green-400 border-green-500/40",
  oshpaz: "bg-orange-600/20 text-orange-400 border-orange-500/40",
  dastavkachi: "bg-cyan-600/20 text-cyan-400 border-cyan-500/40",
  warehouse_manager: "bg-indigo-600/20 text-indigo-400 border-indigo-500/40",
  supplier: "bg-amber-600/20 text-amber-500 border-amber-500/40",
};
const SAME_COLOR: Record<string, string> = { shop_admin: "admin", shop_kassir: "kassir", warehouse_delivery: "dastavkachi" };
const roleColor = (role: string) => ROLE_COLORS[SAME_COLOR[role] ?? role] ?? "bg-slate-600/20 text-muted-foreground border-border";

export default function OwnerUsers() {
  const { data: users, isLoading } = useListUsers();
  const { data: venues } = useListVenues();
  const qc = useQueryClient();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<{ id: number } | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);

  const getVenueVertical = (venueId: string) => {
    if (!venueId || venueId === "none" || !venues) return null;
    const venue = venues.find((v) => v.id === Number(venueId));
    return (venue as any)?.vertical || "horeca";
  };

  // Korxona tanlanmagan bo'lsa ikkala yo'nalish ham ko'rinadi: nomlari bir xil, shuning uchun sarlavha ostida
  const formRoleGroups = useMemo(() => {
    const groups = [{ vertical: "horeca", title: "HoReCa", roles: HORECA_ROLES }, { vertical: "retail", title: tr("Retail"), roles: RETAIL_ROLES }];
    const vertical = getVenueVertical(form.venueId);
    return vertical ? groups.filter(g => g.vertical === vertical) : groups;
  }, [form.venueId, venues]);
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: number; name: string } | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [venueFilter, setVenueFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);

  const saveUser = useMutation({
    mutationFn: ({ id, data }: { id?: number; data: Record<string, unknown> }) =>
      apiFetch(id ? `/api/users/${id}` : "/api/users", { method: id ? "PUT" : "POST", body: JSON.stringify(data) }),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: getListUsersQueryKey() });
      setOpen(false);
      setEditingUser(null);
      setForm(emptyForm);
      toast({ title: id ? tr("Foydalanuvchi yangilandi") : tr("Foydalanuvchi qo'shildi") });
    },
    onError: (err: Error) => toast({ title: err.message || tr("Xatolik"), variant: "destructive" }),
  });

  const deleteUser = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/users/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: getListUsersQueryKey() });
      setDeleteConfirm(null);
      toast({ title: tr("Foydalanuvchi o'chirildi") });
    },
    onError: (err: Error) => toast({ title: err.message || tr("Xatolik"), variant: "destructive" }),
  });

  const openCreate = () => {
    setEditingUser(null);
    setForm(emptyForm);
    setOpen(true);
  };

  const openEdit = (u: { id: number; phone?: string | null; name?: string | null; role: string; venueId?: number | null }) => {
    setEditingUser({ id: u.id });
    setForm({
      phone: u.phone ?? "",
      password: "",
      name: u.name ?? "",
      role: u.role as UserInputRole,
      venueId: u.venueId ? String(u.venueId) : "",
    });
    setOpen(true);
  };

  const handleSave = () => {
    const data: Record<string, unknown> = { phone: form.phone, name: form.name.trim() || (editingUser ? "" : null) };
    if (form.password) data.password = form.password;
    if ((form.role as string) !== "supplier") {
      data.role = form.role;
      data.venueId = Number(form.venueId) || null; // "none": korxonaga biriktirilmagan
    }
    saveUser.mutate({ id: editingUser?.id, data });
  };

  const filtered = useMemo(() => {
    if (!users) return [];
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const digits = q.replace(/\D/g, "");
      const nameMatch = !q || !!u.name?.toLowerCase().includes(q) || (!!digits && (u.phone ?? "").includes(digits));
      const roleMatch = roleFilter === "all" || roleName(u.role) === roleFilter;
      const venueMatch = venueFilter === "all" || String(u.venueId ?? "none") === venueFilter;
      return nameMatch && roleMatch && venueMatch;
    });
  }, [users, search, roleFilter, venueFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paginated = filtered.slice((page - 1) * perPage, page * perPage);

  const PER_PAGE_OPTIONS = [15, 30, 50];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">{tr("Foydalanuvchilar")}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{tr("Barcha foydalanuvchilar")}</p>
        </div>
        <Button onClick={openCreate} className="bg-primary hover:bg-primary/90 shrink-0" size="sm">
          <Plus className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">{tr("Yangi Foydalanuvchi")}</span>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={tr("Ism yoki telefon bo'yicha...")}
            className="bg-input border-input pl-9 h-9 text-sm"
          />
        </div>
        <Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v); setPage(1); }}>
          <SelectTrigger className="bg-input border-input h-9 w-[130px] text-sm">
            <SelectValue placeholder={tr("Rol")} />
          </SelectTrigger>
          <SelectContent className="bg-input border-input">
            <SelectItem value="all">{tr("Barcha rollar")}</SelectItem>
            {ROLE_NAMES.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={venueFilter} onValueChange={(v) => { setVenueFilter(v); setPage(1); }}>
          <SelectTrigger className="bg-input border-input h-9 w-[170px] text-sm">
            <SelectValue placeholder={tr("Korxona")} />
          </SelectTrigger>
          <SelectContent className="bg-input border-input">
            <SelectItem value="all">{tr("Barcha korxonalar")}</SelectItem>
            <SelectItem value="none">{tr("Biriktirilmagan")}</SelectItem>
            {venues?.map((v) => (
              <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card className="bg-card border-border">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="text-muted-foreground text-center py-12">{tr("Yuklanmoqda...")}</div>
          ) : !paginated.length ? (
            <div className="text-center py-16">
              <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">{tr("Foydalanuvchi topilmadi")}</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Foydalanuvchi")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground hidden sm:table-cell">{tr("Telefon (login)")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Rol")}</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground hidden md:table-cell">{tr("Korxona")}</th>
                      <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{tr("Amallar")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginated.map((u) => {
                      return (
                        <tr key={u.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                                <span className="text-xs font-bold text-muted-foreground">
                                  {(u.name || u.phone || "—").charAt(0).toUpperCase()}
                                </span>
                              </div>
                              <span className="font-medium text-foreground truncate max-w-[180px]">{u.name || u.phone || "—"}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell whitespace-nowrap">{u.phone ? `+998 ${localPhone(u.phone).replace(/^(\d{2})(\d{3})(\d{2})(\d{2})$/, "$1 $2 $3 $4")}` : "—"}</td>
                          <td className="px-4 py-3"><Badge variant="outline" className={roleColor(u.role)}>{roleName(u.role)}</Badge></td>
                          <td className="px-4 py-3 text-muted-foreground hidden md:table-cell truncate max-w-[180px]">
                            {u.venueName || <span className="text-xs italic">{tr("Biriktirilmagan")}</span>}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {u.role !== "owner" && (
                              <div className="flex items-center justify-end gap-1">
                                <button onClick={() => openEdit(u)} className="p-1.5 text-muted-foreground hover:text-primary transition-colors" title={tr("Tahrirlash")}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => setDeleteConfirm({ id: u.id, name: u.name || u.phone || "—" })}
                                  className="p-1.5 text-muted-foreground hover:text-red-500 transition-colors"
                                  title={tr("O'chirish")}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <TablePagination page={page} setPage={setPage} pageSize={perPage} setPageSize={setPerPage} totalPages={totalPages} totalItems={filtered.length} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Dialog */}
      <Dialog open={open} onOpenChange={(v) => { if (!v) { setEditingUser(null); setForm(emptyForm); } setOpen(v); }}>
        <DialogContent className="bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>{editingUser ? tr("Foydalanuvchini tahrirlash") : tr("Yangi Foydalanuvchi")}</DialogTitle>
            {editingUser && <DialogDescription className="text-muted-foreground">{tr("Parolni o'zgartirish uchun yangi parol kiriting")}</DialogDescription>}
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>{tr("Ism")}</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={tr("To'liq ism")} className="bg-input border-input mt-1" />
            </div>
            <div>
              <Label>{tr("Telefon raqam (login) *")}</Label>
              <div className="mt-1"><PhoneInput autoComplete="off" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} /></div>
            </div>
            <div>
              <Label>{editingUser ? tr("Yangi parol (bo'sh qoldirilsa o'zgarmaydi)") : tr("Parol")}</Label>
              <div className="mt-1"><PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={tr("Kamida 8 ta belgi")} /></div>
            </div>
            {(form.role as string) !== "supplier" && (
              <div>
                <Label>{tr("Korxona")}</Label>
                <Select value={form.venueId} onValueChange={(v) => {
                  const vertical = getVenueVertical(v);
                  const roles = vertical === "retail" ? RETAIL_ROLES : HORECA_ROLES;
                  setForm({ ...form, venueId: v, role: (!vertical || roles.includes(form.role) ? form.role : roles.find((r) => roleName(r) === roleName(form.role)) ?? roles[0]) as UserInputRole });
                }}>
                  <SelectTrigger className="bg-input border-input mt-1">
                    <SelectValue placeholder={tr("Korxona tanlang")} />
                  </SelectTrigger>
                  <SelectContent className="bg-input border-input">
                    <SelectItem value="none">{tr("Biriktirilmagan")}</SelectItem>
                    {venues?.map((v) => (
                      <SelectItem key={v.id} value={String(v.id)}>{v.name} ({(v as any).vertical === "retail" ? tr("Retail") : "HoReCa"})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {(form.role as string) !== "supplier" && <div>
              <Label>{tr("Roli")}</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as UserInputRole })}>
                <SelectTrigger className="bg-input border-input mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-input border-input">
                  {formRoleGroups.map((g) => (
                    <SelectGroup key={g.vertical}>
                      {formRoleGroups.length > 1 && <SelectLabel>{g.title}</SelectLabel>}
                      {g.roles.map((r) => <SelectItem key={r} value={r}>{roleName(r)}</SelectItem>)}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setOpen(false); setEditingUser(null); setForm(emptyForm); }}>{tr("Bekor")}</Button>
            <Button
              onClick={handleSave}
              disabled={!phoneReady(form.phone) || (!editingUser && !form.password) || saveUser.isPending}
              className="bg-primary hover:bg-primary/90"
            >
              {saveUser.isPending ? tr("Saqlanmoqda...") : tr("Saqlash")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent className="bg-card border-border text-foreground max-w-sm">
          <DialogHeader>
            <DialogTitle>{tr("Foydalanuvchini o'chirish")}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {tr("\"{0}\" foydalanuvchisini o'chirmoqchimisiz? Bu amalni qaytarib bo'lmaydi.", deleteConfirm?.name)}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteConfirm(null)}>{tr("Bekor qilish")}</Button>
            <Button
              variant="destructive"
              onClick={() => deleteConfirm && deleteUser.mutate(deleteConfirm.id)}
              disabled={deleteUser.isPending}
            >
              {deleteUser.isPending ? tr("O'chirilmoqda...") : tr("O'chirish")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

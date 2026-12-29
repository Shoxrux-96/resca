import { useLive } from "@/lib/live";
import { useState, useEffect, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import { BarcodeField, CodeDialog } from "@/components/barcode-field";
import { Package, Plus, Search, Edit2, Trash2, Barcode, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { isCountUnit, splitPacks, stockText } from "@/lib/stock";
import { PhotoDialog, PhotoInput, uploadPhoto } from "@/components/product-photo-input";
import { ProductPhoto } from "@/components/product-photo";
import { ReceiveDialog } from "./receive-dialog";
import { exactSum, formatMoney, formatNumber } from "@/lib/money";
import { tr, trv } from "@/lib/i18n";

function fmt(n: number) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n) + ` ${tr("so'm")}`;
}



type Product = {
  id: number;
  name: string;
  price: number;
  costPrice: number;
  category: string;
  barcode: string | null;
  description: string | null;
  stock: number | null;
  unit: string;
  packUnit: string | null;
  packSize: number;
  packPrice: number | null;
  expiryDate: string | null;
  manufacturer?: string | null;
  country?: string | null;
  productionDate?: string | null;
  lotNumber?: string | null;
  isScale: boolean;
  isAvailable: boolean;
  imageUrl: string | null;
};

const UNITS = ["dona", "pachka", "blok", "kg", "gr", "litr", "metr", "quti", "paket", "dasta", "sm", "ml", "o'ram", "komplekt", "qop"];
const PACK_UNITS = ["dona", "pachka", "blok", "kg", "gr", "litr", "metr", "quti", "paket", "dasta", "sm", "ml", "o'ram", "komplekt", "qop"];

export const CATEGORIES = [
  "Meva va sabzavotlar",
  "Sut va sut mahsulotlari",
  "Go'sht va go'sht mahsulotlari",
  "Baliq va dengiz mahsulotlari",
  "Non va non mahsulotlari",
  "Don va yorma mahsulotlari",
  "Yog', sous va ziravorlar",
  "Shirinliklar va qandolat mahsulotlari",
  "Gazaklar (Snacks)",
  "Ichimliklar",
  "Spirtli ichimliklar",
  "Konserva va yarim tayyor mahsulotlar",
  "Muzlatilgan mahsulotlar",
  "Choy va qahva",
  "Kiyim-kechak",
  "Oyoq kiyimlar",
  "Sumka va aksessuarlar",
  "Maishiy texnika",
  "Elektronika va gadjetlar",
  "Uy-ro'zg'or buyumlari",
  "Tozalash va yuvish vositalari",
  "Shaxsiy gigiyena vositalari",
  "Kosmetika va parfyumeriya",
  "Bolalar mahsulotlari",
  "Kantselyariya va ofis buyumlari",
  "O'yinchoqlar",
  "Xo'jalik va qurilish mollari",
  "Avtomobil mahsulotlari",
  "Sport va dam olish mahsulotlari",
  "Uy hayvonlari mahsulotlari",
  "Sovg'alar, suvenirlar va bezaklar",
];

const emptyForm = {
  name: "", costPrice: "", price: "", category: "", barcode: "",
  stock: "", looseStock: "", unit: "dona", packUnit: "", packSize: "1", packPrice: "", expiryDate: "", description: "", isScale: false,
  manufacturer: "", country: "", productionDate: "", lotNumber: "",
};

export default function RetailProducts() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;
  const role = user?.role as string;
  const canEdit = role === "shop_admin"; // tahrirlash va o'chirish; mahsulot qo'shish va kirim hamma hodimga ochiq
  const [photoFor, setPhotoFor] = useState<Product | null>(null);
  const [photo, setPhoto] = useState<string | null>(null); // formadagi rasm: saqlangani, yangi tanlangani yoki yo'q
  const [saving, setSaving] = useState(false);
  const running = useRef(false); // ikki marta bosilsa ham bitta mahsulot ochiladi
  const [receiving, setReceiving] = useState<Product | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [showCode, setShowCode] = useState<string | null>(null);

  const loadProducts = () => {
    if (!venueId) return;
    apiFetch<Product[]>(`/api/venues/${venueId}/products`)
      .then(setProducts)
      .finally(() => setLoading(false));
  };

  const live = useLive();
  useEffect(() => { loadProducts(); }, [venueId, live]);

  const resetForm = () => {
    setForm({ ...emptyForm });
    setPhoto(null);
    setEditingId(null);
    setShowForm(false);
  };

  // Qadoqli mahsulot qoldig'i ikki maydonda: butun qadoqlar va ortib qolgan donalar
  const stockToInput = (p: Parameters<typeof splitPacks>[0]) => {
    if (p.stock == null) return { stock: "", looseStock: "" };
    const split = splitPacks(p);
    return split ? { stock: String(split.packs), looseStock: split.loose ? String(split.loose) : "" } : { stock: String(p.stock), looseStock: "" };
  };
  const formPackSize = (f: typeof form) => (!f.isScale && f.packUnit && Number(f.packSize) > 1 ? Number(f.packSize) : 1);
  const formStock = (f: typeof form) => (f.stock || f.looseStock
    ? Number((Number(f.stock || 0) * formPackSize(f) + (formPackSize(f) > 1 ? Number(f.looseStock || 0) : 0)).toFixed(7)) : null);
  /** Tahrirlashda qadoq o'zgarsa ombordagi jami miqdor o'zgarmaydi, faqat yangi qadoqqa qayta bo'linadi. */
  const setPack = (patch: Partial<typeof form>) => setForm(f => {
    const next = { ...f, ...patch };
    return editingId ? { ...next, ...stockToInput({ stock: formStock(f), isScale: next.isScale, packUnit: next.packUnit, packSize: Number(next.packSize) || 1 }) } : next;
  });

  const startEdit = (p: Product) => {
    setForm({
      name: p.name,
      costPrice: p.costPrice ? String(p.costPrice) : "",
      price: String(p.price),
      category: p.category,
      barcode: p.barcode ?? "",
      ...stockToInput(p),
      unit: p.unit || "dona",
      packUnit: p.packUnit ?? "",
      packSize: p.packSize ? String(p.packSize) : "1",
      packPrice: p.packPrice ? String(p.packPrice) : "",
      expiryDate: p.expiryDate ?? "",
      description: p.description ?? "",
      isScale: p.isScale || false,
      manufacturer: p.manufacturer ?? "",
      country: p.country ?? "",
      productionDate: p.productionDate ?? "",
      lotNumber: p.lotNumber ?? "",
    });
    setPhoto(p.imageUrl);
    setEditingId(p.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (running.current || !venueId || !form.name || !form.price || !form.category) return;
    const original = products.find(p => p.id === editingId);
    const stock = formStock(form);
    const stockUntouched = original && stock === original.stock;
    if (!stockUntouched && !form.isScale && isCountUnit(form.unit) && [form.stock, form.looseStock, stock].some(v => !Number.isInteger(Number(v || 0)))) {
      toast({ title: tr("Miqdor butun son bo'lishi kerak"), description: tr("\"{0}\" kasr bo'lmaydi. Tarozida sotilsa, tarozi belgisini yoqing", trv(form.unit)), variant: "destructive" });
      return;
    }
    const body = {
      name: form.name,
      // O'zgartirilmagan qoldiq va tan narx yuborilmaydi: shu orada sotuv bo'lsa, u bekor bo'lib qolmasin
      costPrice: original && Number(form.costPrice || 0) === (original.costPrice || 0) ? undefined : Number(form.costPrice || 0),
      price: Number(form.price),
      category: form.category,
      barcode: form.barcode || null,
      description: form.description || null,
      stock: stockUntouched ? undefined : stock ?? (original ? null : 0),
      unit: form.unit || "dona",
      packUnit: form.packUnit || null,
      packSize: form.packSize ? Number(form.packSize) : 1,
      packPrice: form.packPrice ? Number(form.packPrice) : null,
      expiryDate: form.expiryDate || null,
      manufacturer: form.manufacturer || null,
      country: form.country || null,
      productionDate: form.productionDate || null,
      lotNumber: form.lotNumber || null,
      isScale: form.isScale,
    };

    running.current = true;
    setSaving(true);
    try {
      let id = editingId;
      if (editingId) {
        await apiFetch(`/api/venues/${venueId}/products/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast({ title: tr("Mahsulot yangilandi") });
      } else {
        id = (await apiFetch<Product>(`/api/venues/${venueId}/products`, {
          method: "POST",
          body: JSON.stringify(body),
        })).id;
        toast({ title: tr("Mahsulot qo'shildi") });
      }
      // Mahsulot saqlangan: rasm yuklanmasa forma qayta yuborilib, ikkinchi mahsulot ochilib qolmasin
      if (photo !== (original?.imageUrl ?? null)) await uploadPhoto(venueId, id!, photo).catch((e: Error) =>
        toast({ title: tr("Mahsulot saqlandi, rasm yuklanmadi"), description: tr("{0}. Ro'yxatdagi rasm belgisini bosib qayta urinib ko'ring", e.message), variant: "destructive" }));
      resetForm();
      loadProducts();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    } finally {
      running.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!venueId) return;
    if (!confirm(tr("Mahsulotni o'chirmoqchimisiz?"))) return;
    try {
      await apiFetch(`/api/venues/${venueId}/products/${id}`, { method: "DELETE" });
      toast({ title: tr("Mahsulot o'chirildi") });
      loadProducts();
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    }
  };

  const usedCategories = [...new Set(products.map(p => p.category))].sort();

  const filtered = products.filter(p =>
    (!catFilter || p.category === catFilter) && (
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.barcode && p.barcode.includes(search)) ||
    p.category.toLowerCase().includes(search.toLowerCase()))
  );

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);


  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Package className="h-6 w-6" />{" "}{tr("Mahsulotlar")}
        </h1>
      </div>

      {/* Search + Filter + Add */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={tr("Qidirish...")}
            value={search}
            onChange={e => { setSearch(e.target.value); resetPage(); }}
            className="pl-10 h-9"
          />
        </div>
        <select className="h-9 rounded-md border border-input bg-background px-3 text-sm min-w-[160px]"
          value={catFilter} onChange={e => { setCatFilter(e.target.value); resetPage(); }}>
          <option value="">{tr("Barcha kategoriya")}</option>
          {usedCategories.map(c => <option key={c} value={c}>{trv(c)}</option>)}
        </select>
        <Button onClick={() => { resetForm(); setShowForm(true); }} className="bg-primary hover:bg-primary/90 h-9 shrink-0">
          <Plus className="h-4 w-4 mr-1" />{" "}{tr("Yangi mahsulot")}
        </Button>
      </div>

      {/* Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={e => { if (e.target === e.currentTarget) resetForm(); }}>
          <div className="bg-card rounded-2xl shadow-2xl w-full max-w-xl mx-4 max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-200 border border-border">
            {/* Header */}
            <div className="bg-primary px-5 py-3.5 relative overflow-hidden">
              <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48Y2lyY2xlIGN4PSIyMCIgY3k9IjIwIiByPSIxIiBmaWxsPSJyZ2JhKDI1NSwyNTUsMjU1LDAuMSkiLz48L3N2Zz4=')] opacity-50" />
              <div className="relative flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="bg-white/20 rounded-lg p-2">
                    <Package className="h-4 w-4 text-white" />
                  </div>
                  <h2 className="text-base font-bold text-white">{editingId ? tr("Mahsulotni tahrirlash") : tr("Yangi mahsulot")}</h2>
                </div>
                <button onClick={resetForm} className="bg-white/20 hover:bg-white/30 rounded-lg p-1.5 transition-colors">
                  <X className="h-4 w-4 text-white" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="overflow-y-auto max-h-[calc(90vh-130px)] px-5 py-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Rasmi (ixtiyoriy, onlayn do'kon va botda ko'rinadi)")}</label>
                <PhotoInput value={photo} category={form.category} onChange={setPhoto} />
              </div>

              {/* Nomi + Tarozi */}
              <div className="flex items-end gap-2.5">
                <div className="flex-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Mahsulot nomi *")}</label>
                  <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={tr("Masalan: Coca-Cola 1.5L")} className="h-9 border-input bg-input" />
                </div>
                <div className="flex items-center gap-2 shrink-0 pb-0.5">
                  <span className="text-xs text-muted-foreground">{tr("⚖ Tarozi")}</span>
                  <button type="button" onClick={() => setForm(f => ({ ...f, isScale: !f.isScale }))}
                    className={`relative w-11 h-6 rounded-full transition-colors ${form.isScale ? "bg-primary" : "bg-muted-foreground/40"}`}>
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${form.isScale ? "translate-x-5" : ""}`} />
                  </button>
                </div>
              </div>

              {/* Kategoriya + Muddat */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Kategoriya *")}</label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm"
                    value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                    <option value="">{tr("Tanlang...")}</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{trv(c)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Yaroqlilik muddati")}</label>
                  <input type="date" value={form.expiryDate} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))}
                    className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm [&::-webkit-calendar-picker-indicator]:order-1 [&::-webkit-calendar-picker-indicator]:ml-auto" />
                </div>
              </div>

              {/* Ishlab chiqaruvchi va partiya */}
              <div className="grid grid-cols-2 gap-2.5">
                {([
                  ["manufacturer", tr("Ishlab chiqaruvchi"), "text"],
                  ["country", tr("Davlat"), "text"],
                  ["productionDate", tr("Ishlab chiqarilgan sana"), "date"],
                  ["lotNumber", tr("Partiya raqami"), "text"],
                ] as const).map(([key, label, type]) => (
                  <div key={key}>
                    <label className="text-xs font-medium text-muted-foreground mb-1 block">{label}</label>
                    <Input type={type} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} className="h-9 border-input bg-input" />
                  </div>
                ))}
              </div>

              {/* Narxlar */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Tan narx *")}</label>
                  <div className="relative">
                    <Input type="number" value={form.costPrice} onChange={e => setForm(f => ({ ...f, costPrice: e.target.value }))} placeholder="0" className="h-9 pr-12 border-input bg-input" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{tr("so'm")}</span>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Sotuv narx *")}</label>
                  <div className="relative">
                    <Input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="0" className="h-9 pr-12 border-input bg-input" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{tr("so'm")}</span>
                  </div>
                </div>
              </div>
              {form.costPrice && form.price && Number(form.price) > Number(form.costPrice) && (
                <div className="text-xs text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg px-3 py-1.5 -mt-1">
                  {tr("Foyda: {0} so'm ({1}%)", new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(form.price) - Number(form.costPrice)), Number((((Number(form.price) - Number(form.costPrice)) / Number(form.costPrice)) * 100).toFixed(2)))}
                </div>
              )}

              {editingId && (
                <p className="text-xs text-muted-foreground -mt-1">
                  {tr("Miqdorni oshirsangiz, qo'shilgani shu tan narx bilan yangi partiya bo'ladi, eskisining narxi o'zgarmaydi. Faqat tan narxni o'zgartirsangiz, hozir sotilayotgan partiya narxi tuzatiladi.")}
                </p>
              )}

              {/* Miqdor + Birlik */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Miqdori{0} *", formPackSize(form) > 1 ? `, ${trv(form.packUnit)}` : "")}</label>
                  <Input type="number" value={form.stock} onChange={e => setForm(f => ({ ...f, stock: e.target.value }))} placeholder="0" className="h-9 border-input bg-input" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Birlik *")}</label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm"
                    value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}>
                    {UNITS.map(u => <option key={u} value={u}>{trv(u)}</option>)}
                  </select>
                </div>
              </div>

              {formPackSize(form) > 1 && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="loose-stock" className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Yana ochiq {0}", trv(form.unit))}</label>
                    <Input id="loose-stock" type="number" min="0" value={form.looseStock} onChange={e => setForm(f => ({ ...f, looseStock: e.target.value }))} placeholder="0" className="h-9 border-input bg-input" />
                  </div>
                  <div className="self-end pb-2 text-xs text-muted-foreground">{tr("Jami: {0} {1}", formatNumber(formStock(form) ?? 0), trv(form.unit))}</div>
                </div>
              )}

              {/* Qadoq */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Qadoq turi")}</label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm"
                    value={form.packUnit} onChange={e => setPack({ packUnit: e.target.value, packSize: e.target.value ? (form.packSize || "1") : "" })}>
                    <option value="">{tr("Qadoqsiz")}</option>
                    {PACK_UNITS.map(u => <option key={u} value={u}>{trv(u)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">1 {trv(form.packUnit) || tr("qadoq")} = ? {trv(form.unit)}</label>
                  <Input type="number" value={form.packSize} onChange={e => setPack({ packSize: e.target.value })}
                    placeholder="6" min="1" disabled={!form.packUnit} className="h-9 border-input bg-input" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Qadoq narxi")}</label>
                  <Input type="number" value={form.packPrice} onChange={e => setForm(f => ({ ...f, packPrice: e.target.value }))}
                    placeholder="0" min="0" disabled={!form.packUnit} className="h-9 border-input bg-input" />
                </div>
              </div>
              {form.packUnit && form.packSize && (
                <div className="text-xs text-primary bg-primary/10 rounded-lg px-3 py-1.5 -mt-1">
                  {tr("1 {0} = {1} {2}{3}. Bloklab ham donalab ham sotish mumkin.", trv(form.packUnit), form.packSize, trv(form.unit), form.packPrice ? tr(", qadoq narxi: {0} so'm", Number(form.packPrice).toLocaleString("ru-RU")) : "")}
                </div>
              )}

              {formPackSize(form) > 1 && Number(form.packPrice) > 0 && Number(form.costPrice) > 0 && Number(form.packPrice) <= Number(form.costPrice) * formPackSize(form) && (
                <div className="text-xs text-red-500 bg-red-500/10 rounded-lg px-3 py-1.5 -mt-1">
                  {tr("1 {0} tan narxi {1}: qadoq narxi undan yuqori emas, foyda bo'lmaydi.", trv(form.packUnit), formatMoney(exactSum([[form.costPrice, form.packSize]])))}
                </div>
              )}

              <BarcodeField value={form.barcode} onChange={barcode => setForm(f => ({ ...f, barcode }))} />

              {/* Tavsif */}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">{tr("Tavsif (onlayn do'kon va botda mijozga ko'rinadi)")}</label>
                <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder={tr("Qo'shimcha ma'lumot")} className="h-9 border-input bg-input" />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-5 py-3 border-t border-border bg-muted">
              <p className="text-xs text-muted-foreground">{tr("* — majburiy maydonlar")}</p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={resetForm} className="h-9 px-4 text-sm">{tr("Bekor qilish")}</Button>
                <Button onClick={handleSubmit} disabled={saving} className="h-9 px-5 text-sm ">
                  {saving ? tr("Saqlanmoqda...") : editingId ? tr("Saqlash") : tr("Qo'shish")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Products table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium">{tr("Nomi")}</th>
                  <th className="text-left p-3 font-medium">{tr("Kategoriya")}</th>
                  <th className="text-left p-3 font-medium">{tr("Barcode")}</th>
                  {canEdit && <th className="text-right p-3 font-medium">{tr("Tan narx")}</th>}
                  <th className="text-right p-3 font-medium">{tr("Sotuv narx")}</th>
                  <th className="text-left p-3 font-medium">{tr("Birlik")}</th>
                  <th className="text-right p-3 font-medium">{tr("Miqdori")}</th>
                  <th className="text-right p-3 font-medium">{tr("Amallar")}</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(p => (
                  <tr key={p.id} className="border-b hover:bg-muted/30">
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <button type="button" title={p.imageUrl ? tr("Rasm") : tr("Rasm qo'yish")} aria-label={tr("{0}: rasm", p.name)} disabled={!canEdit && !!p.imageUrl} onClick={() => setPhotoFor(p)}
                          className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border enabled:hover:ring-2 enabled:hover:ring-primary"><ProductPhoto url={p.imageUrl} category={p.category} /></button>
                        <div><div className="font-medium">{p.name}</div>
                          {p.description && <div className="text-xs text-muted-foreground">{p.description}</div>}</div>
                      </div>
                    </td>
                    <td className="p-3">{trv(p.category)}</td>
                    <td className="p-3">
                      {p.barcode ? (
                        <div className="flex items-center gap-1">
                          <button className="flex items-center gap-1 text-xs hover:text-primary cursor-pointer"
                            onClick={() => setShowCode(p.barcode)} title={tr("Ko'rish")}>
                            <Barcode className="h-3 w-3" /> {p.barcode}
                          </button>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    {canEdit && <td className="p-3 text-right">{p.costPrice ? fmt(p.costPrice) : "—"}</td>}
                    <td className="p-3 text-right font-medium">{fmt(p.price)}</td>
                    <td className="p-3">
                      {p.packUnit && p.packSize > 1 ? <>1 {trv(p.packUnit)} = {formatNumber(p.packSize)} {trv(p.unit)}{!!p.packPrice && <div className="whitespace-nowrap text-xs text-muted-foreground">{formatMoney(p.packPrice)}</div>}</> : trv(p.unit)}
                    </td>
                    <td className="p-3 text-right">{p.stock == null ? "—" : <>{formatNumber(p.stock)} {trv(p.unit)}{splitPacks(p) && <div className="whitespace-nowrap text-xs text-muted-foreground">{stockText(p)}</div>}</>}</td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setReceiving(p)}>
                          <Plus className="mr-1 h-3 w-3" />{" "}{tr("Kirim")}
                        </Button>
                        {canEdit && <>
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(p)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(p.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                        </>}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">{tr("Mahsulot topilmadi")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination {...pag} />
        </CardContent>
      </Card>

      {photoFor && venueId && <PhotoDialog venueId={venueId} product={photoFor} canRemove={canEdit} onClose={() => setPhotoFor(null)} onSaved={() => { setPhotoFor(null); loadProducts(); }} />}

      {receiving && (
        <ReceiveDialog product={receiving} canPrice={canEdit || role === "warehouse_manager"} onClose={() => setReceiving(null)}
          onSaved={() => { setReceiving(null); loadProducts(); }} />
      )}

      {showCode && <CodeDialog code={showCode} onClose={() => setShowCode(null)} />}
    </div>
  );
}

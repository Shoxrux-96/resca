import { useLive } from "@/lib/live";
import { useState, useEffect, useRef, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import {
  Package, Plus, Search, Edit2, Trash2, Barcode, X, Download, RefreshCw, QrCode,
  DollarSign, Tag, BoxIcon, CalendarDays, FileText, ScanLine,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { isCountUnit, splitPacks, stockText } from "@/lib/stock";
import { ReceiveDialog } from "./receive-dialog";
import { exactSum, formatMoney, formatNumber } from "@/lib/money";

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 2 }).format(n) + " so'm";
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
  const [receiving, setReceiving] = useState<Product | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [showCode, setShowCode] = useState<{ code: string; type: "barcode" | "qrcode" } | null>(null);
  const barcodeCanvasRef = useRef<HTMLCanvasElement>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  const generateBarcode = useCallback(() => {
    const code = "200" + String(Date.now()).slice(-10);
    setForm(f => ({ ...f, barcode: code }));
  }, []);

  const detectCodeType = (code: string): "barcode" | "qrcode" => {
    if (/^[0-9]+$/.test(code) && code.length <= 13) return "barcode";
    if (code.length > 20 || /[a-zA-Z:\/]/.test(code)) return "qrcode";
    return "barcode";
  };

  const renderCodePreview = useCallback((code: string, forceType?: "barcode" | "qrcode") => {
    const type = forceType || detectCodeType(code);
    setShowCode({ code, type });
    setTimeout(() => {
      if (type === "barcode" && barcodeCanvasRef.current) {
        try {
          JsBarcode(barcodeCanvasRef.current, code, {
            format: "CODE128", width: 2, height: 80,
            displayValue: true, fontSize: 16, margin: 10,
          });
        } catch {}
      } else if (type === "qrcode" && qrCanvasRef.current) {
        QRCode.toCanvas(qrCanvasRef.current, code, {
          width: 200, margin: 2,
        }).catch(() => {});
      }
    }, 50);
  }, []);

  const downloadCode = useCallback(() => {
    if (!showCode) return;
    const canvas = showCode.type === "barcode" ? barcodeCanvasRef.current : qrCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `${showCode.type}-${showCode.code}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }, [showCode]);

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
    setEditingId(p.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!venueId || !form.name || !form.price || !form.category) return;
    const original = products.find(p => p.id === editingId);
    const stock = formStock(form);
    const stockUntouched = original && stock === original.stock;
    if (!stockUntouched && !form.isScale && isCountUnit(form.unit) && [form.stock, form.looseStock, stock].some(v => !Number.isInteger(Number(v || 0)))) {
      toast({ title: "Miqdor butun son bo'lishi kerak", description: `"${form.unit}" kasr bo'lmaydi. Tarozida sotilsa, tarozi belgisini yoqing`, variant: "destructive" });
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

    try {
      if (editingId) {
        await apiFetch(`/api/venues/${venueId}/products/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast({ title: "Mahsulot yangilandi" });
      } else {
        await apiFetch(`/api/venues/${venueId}/products`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast({ title: "Mahsulot qo'shildi" });
      }
      resetForm();
      loadProducts();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    }
  };

  const handleDelete = async (id: number) => {
    if (!venueId) return;
    if (!confirm("Mahsulotni o'chirmoqchimisiz?")) return;
    try {
      await apiFetch(`/api/venues/${venueId}/products/${id}`, { method: "DELETE" });
      toast({ title: "Mahsulot o'chirildi" });
      loadProducts();
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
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
          <Package className="h-6 w-6" /> Mahsulotlar
        </h1>
      </div>

      {/* Search + Filter + Add */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Qidirish..."
            value={search}
            onChange={e => { setSearch(e.target.value); resetPage(); }}
            className="pl-10 h-9"
          />
        </div>
        <select className="h-9 rounded-md border border-input bg-background px-3 text-sm min-w-[160px]"
          value={catFilter} onChange={e => { setCatFilter(e.target.value); resetPage(); }}>
          <option value="">Barcha kategoriya</option>
          {usedCategories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <Button onClick={() => { resetForm(); setShowForm(true); }} className="bg-primary hover:bg-primary/90 h-9 shrink-0">
          <Plus className="h-4 w-4 mr-1" /> Yangi mahsulot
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
                  <h2 className="text-base font-bold text-white">{editingId ? "Mahsulotni tahrirlash" : "Yangi mahsulot"}</h2>
                </div>
                <button onClick={resetForm} className="bg-white/20 hover:bg-white/30 rounded-lg p-1.5 transition-colors">
                  <X className="h-4 w-4 text-white" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="overflow-y-auto max-h-[calc(90vh-130px)] px-5 py-4 space-y-3">
              {/* Nomi + Tarozi */}
              <div className="flex items-end gap-2.5">
                <div className="flex-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Mahsulot nomi *</label>
                  <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Masalan: Coca-Cola 1.5L" className="h-9 border-input bg-input" />
                </div>
                <div className="flex items-center gap-2 shrink-0 pb-0.5">
                  <span className="text-xs text-muted-foreground">⚖ Tarozi</span>
                  <button type="button" onClick={() => setForm(f => ({ ...f, isScale: !f.isScale }))}
                    className={`relative w-11 h-6 rounded-full transition-colors ${form.isScale ? "bg-primary" : "bg-muted-foreground/40"}`}>
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${form.isScale ? "translate-x-5" : ""}`} />
                  </button>
                </div>
              </div>

              {/* Kategoriya + Muddat */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Kategoriya *</label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm"
                    value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                    <option value="">Tanlang...</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Yaroqlilik muddati</label>
                  <input type="date" value={form.expiryDate} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))}
                    className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm [&::-webkit-calendar-picker-indicator]:order-1 [&::-webkit-calendar-picker-indicator]:ml-auto" />
                </div>
              </div>

              {/* Ishlab chiqaruvchi va partiya */}
              <div className="grid grid-cols-2 gap-2.5">
                {([
                  ["manufacturer", "Ishlab chiqaruvchi", "text"],
                  ["country", "Davlat", "text"],
                  ["productionDate", "Ishlab chiqarilgan sana", "date"],
                  ["lotNumber", "Partiya raqami", "text"],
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
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Tan narx *</label>
                  <div className="relative">
                    <Input type="number" value={form.costPrice} onChange={e => setForm(f => ({ ...f, costPrice: e.target.value }))} placeholder="0" className="h-9 pr-12 border-input bg-input" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">so'm</span>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Sotuv narx *</label>
                  <div className="relative">
                    <Input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="0" className="h-9 pr-12 border-input bg-input" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">so'm</span>
                  </div>
                </div>
              </div>
              {form.costPrice && form.price && Number(form.price) > Number(form.costPrice) && (
                <div className="text-xs text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg px-3 py-1.5 -mt-1">
                  Foyda: {new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 2 }).format(Number(form.price) - Number(form.costPrice))} so'm ({Number((((Number(form.price) - Number(form.costPrice)) / Number(form.costPrice)) * 100).toFixed(2))}%)
                </div>
              )}

              {editingId && (
                <p className="text-xs text-muted-foreground -mt-1">
                  Miqdorni oshirsangiz, qo'shilgani shu tan narx bilan yangi partiya bo'ladi, eskisining narxi o'zgarmaydi. Faqat tan narxni o'zgartirsangiz, hozir sotilayotgan partiya narxi tuzatiladi.
                </p>
              )}

              {/* Miqdor + Birlik */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Miqdori{formPackSize(form) > 1 ? `, ${form.packUnit}` : ""} *</label>
                  <Input type="number" value={form.stock} onChange={e => setForm(f => ({ ...f, stock: e.target.value }))} placeholder="0" className="h-9 border-input bg-input" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Birlik *</label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm"
                    value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}>
                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              {formPackSize(form) > 1 && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="loose-stock" className="text-xs font-medium text-muted-foreground mb-1 block">Yana ochiq {form.unit}</label>
                    <Input id="loose-stock" type="number" min="0" value={form.looseStock} onChange={e => setForm(f => ({ ...f, looseStock: e.target.value }))} placeholder="0" className="h-9 border-input bg-input" />
                  </div>
                  <div className="self-end pb-2 text-xs text-muted-foreground">Jami: {formatNumber(formStock(form) ?? 0)} {form.unit}</div>
                </div>
              )}

              {/* Qadoq */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Qadoq turi</label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-input px-3 py-1.5 text-sm"
                    value={form.packUnit} onChange={e => setPack({ packUnit: e.target.value, packSize: e.target.value ? (form.packSize || "1") : "" })}>
                    <option value="">Qadoqsiz</option>
                    {PACK_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">1 {form.packUnit || "qadoq"} = ? {form.unit}</label>
                  <Input type="number" value={form.packSize} onChange={e => setPack({ packSize: e.target.value })}
                    placeholder="6" min="1" disabled={!form.packUnit} className="h-9 border-input bg-input" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Qadoq narxi</label>
                  <Input type="number" value={form.packPrice} onChange={e => setForm(f => ({ ...f, packPrice: e.target.value }))}
                    placeholder="0" min="0" disabled={!form.packUnit} className="h-9 border-input bg-input" />
                </div>
              </div>
              {form.packUnit && form.packSize && (
                <div className="text-xs text-primary bg-primary/10 rounded-lg px-3 py-1.5 -mt-1">
                  1 {form.packUnit} = {form.packSize} {form.unit}{form.packPrice ? `, qadoq narxi: ${Number(form.packPrice).toLocaleString()} so'm` : ""}. Bloklab ham donalab ham sotish mumkin.
                </div>
              )}

              {formPackSize(form) > 1 && Number(form.packPrice) > 0 && Number(form.costPrice) > 0 && Number(form.packPrice) <= Number(form.costPrice) * formPackSize(form) && (
                <div className="text-xs text-red-500 bg-red-500/10 rounded-lg px-3 py-1.5 -mt-1">
                  1 {form.packUnit} tan narxi {formatMoney(exactSum([[form.costPrice, form.packSize]]))}: qadoq narxi undan yuqori emas, foyda bo'lmaydi.
                </div>
              )}

              {/* Barcode / QR code */}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Barcode / QR code</label>
                <div className="flex gap-1.5">
                  <Input value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} placeholder="Shtrix kod, barcode yoki QR code" className="flex-1 h-9 border-input bg-input" />
                  <Button type="button" size="icon" variant="outline" className="shrink-0 h-9 w-9" title="Generatsiya"
                    onClick={generateBarcode}>
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                  {form.barcode && (
                    <>
                      <Button type="button" size="icon" variant="outline" className="shrink-0 h-9 w-9" title="Barcode"
                        onClick={() => renderCodePreview(form.barcode, "barcode")}>
                        <Barcode className="h-3.5 w-3.5" />
                      </Button>
                      <Button type="button" size="icon" variant="outline" className="shrink-0 h-9 w-9" title="QR code"
                        onClick={() => renderCodePreview(form.barcode, "qrcode")}>
                        <QrCode className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Barcode mavjud bo'lmagan mahsulotlarga ↻ tugmasi orqali barcode generatsiya qilinadi</p>
              </div>

              {/* Tavsif */}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Tavsif</label>
                <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Qo'shimcha ma'lumot" className="h-9 border-input bg-input" />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-5 py-3 border-t border-border bg-muted">
              <p className="text-xs text-muted-foreground">* — majburiy maydonlar</p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={resetForm} className="h-9 px-4 text-sm">Bekor qilish</Button>
                <Button onClick={handleSubmit} className="h-9 px-5 text-sm ">
                  {editingId ? "Saqlash" : "Qo'shish"}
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
                  <th className="text-left p-3 font-medium">Nomi</th>
                  <th className="text-left p-3 font-medium">Kategoriya</th>
                  <th className="text-left p-3 font-medium">Barcode</th>
                  {canEdit && <th className="text-right p-3 font-medium">Tan narx</th>}
                  <th className="text-right p-3 font-medium">Sotuv narx</th>
                  <th className="text-left p-3 font-medium">Birlik</th>
                  <th className="text-right p-3 font-medium">Miqdori</th>
                  <th className="text-right p-3 font-medium">Amallar</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(p => (
                  <tr key={p.id} className="border-b hover:bg-muted/30">
                    <td className="p-3">
                      <div className="font-medium">{p.name}</div>
                      {p.description && <div className="text-xs text-muted-foreground">{p.description}</div>}
                    </td>
                    <td className="p-3">{p.category}</td>
                    <td className="p-3">
                      {p.barcode ? (
                        <div className="flex items-center gap-1">
                          <button className="flex items-center gap-1 text-xs hover:text-primary cursor-pointer"
                            onClick={() => renderCodePreview(p.barcode!)} title="Ko'rish">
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
                      {p.packUnit && p.packSize > 1 ? <>1 {p.packUnit} = {formatNumber(p.packSize)} {p.unit}{!!p.packPrice && <div className="whitespace-nowrap text-xs text-muted-foreground">{formatMoney(p.packPrice)}</div>}</> : p.unit}
                    </td>
                    <td className="p-3 text-right">{p.stock == null ? "—" : <>{formatNumber(p.stock)} {p.unit}{splitPacks(p) && <div className="whitespace-nowrap text-xs text-muted-foreground">{stockText(p)}</div>}</>}</td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setReceiving(p)}>
                          <Plus className="mr-1 h-3 w-3" /> Kirim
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
                  <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">Mahsulot topilmadi</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination {...pag} />
        </CardContent>
      </Card>

      {receiving && (
        <ReceiveDialog product={receiving} canPrice={canEdit || role === "warehouse_manager"} onClose={() => setReceiving(null)}
          onSaved={() => { setReceiving(null); loadProducts(); }} />
      )}

      {/* Code preview modal (Barcode / QR Code) */}
      {showCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setShowCode(null)}>
          <div className="bg-background rounded-xl shadow-2xl p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">
                {showCode.type === "qrcode" ? "QR Code" : "Barcode"}: {showCode.code}
              </h3>
              <button onClick={() => setShowCode(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex justify-center bg-white rounded-lg p-4">
              <canvas ref={barcodeCanvasRef} style={{ display: showCode.type === "barcode" ? "block" : "none" }} />
              <canvas ref={qrCanvasRef} style={{ display: showCode.type === "qrcode" ? "block" : "none" }} />
            </div>
            <div className="flex justify-center gap-2 mt-4">
              <Button variant="outline" onClick={() => renderCodePreview(showCode.code, showCode.type === "barcode" ? "qrcode" : "barcode")}>
                {showCode.type === "barcode" ? <><QrCode className="h-4 w-4 mr-2" /> QR Code</> : <><Barcode className="h-4 w-4 mr-2" /> Barcode</>}
              </Button>
              <Button onClick={downloadCode} className="bg-primary hover:bg-primary/90">
                <Download className="h-4 w-4 mr-2" /> PNG yuklab olish
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

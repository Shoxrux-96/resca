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
} from "lucide-react";

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ").format(n) + " so'm";
}

function getToken(): string | null {
  try {
    const stored = localStorage.getItem("restoCrm_auth");
    if (stored) return JSON.parse(stored).token ?? null;
  } catch {}
  return null;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(init?.headers as Record<string, string> || {}) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (init?.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || await res.text());
  if (res.status === 204) return undefined as T;
  return res.json();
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
  expiryDate: string | null;
  isAvailable: boolean;
};

const UNITS = ["dona", "pachka", "blok", "kg", "gr", "litr", "metr", "quti", "paket", "dasta", "sm", "ml", "o'ram", "komplekt"];
const PACK_UNITS = ["dona", "pachka", "blok", "kg", "gr", "litr", "metr", "quti", "paket", "dasta", "sm", "ml", "o'ram", "komplekt"];

const CATEGORIES = [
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
  stock: "", unit: "dona", packUnit: "", packSize: "1", expiryDate: "", description: "",
};

export default function RetailProducts() {
  const { user } = useAuth();
  const { toast } = useToast();
  const venueId = user?.venueId;

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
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

  useEffect(() => { loadProducts(); }, [venueId]);

  const resetForm = () => {
    setForm({ ...emptyForm });
    setEditingId(null);
    setShowForm(false);
  };

  const startEdit = (p: Product) => {
    setForm({
      name: p.name,
      costPrice: p.costPrice ? String(p.costPrice) : "",
      price: String(p.price),
      category: p.category,
      barcode: p.barcode ?? "",
      stock: p.stock != null ? String(p.stock) : "",
      unit: p.unit || "dona",
      packUnit: p.packUnit ?? "",
      packSize: p.packSize ? String(p.packSize) : "1",
      expiryDate: p.expiryDate ?? "",
      description: p.description ?? "",
    });
    setEditingId(p.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!venueId || !form.name || !form.price || !form.category) return;
    const body = {
      name: form.name,
      costPrice: form.costPrice ? Number(form.costPrice) : 0,
      price: Number(form.price),
      category: form.category,
      barcode: form.barcode || null,
      description: form.description || null,
      stock: form.stock ? Number(form.stock) : null,
      unit: form.unit || "dona",
      packUnit: form.packUnit || null,
      packSize: form.packSize ? Number(form.packSize) : 1,
      expiryDate: form.expiryDate || null,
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

  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.barcode && p.barcode.includes(search)) ||
    p.category.toLowerCase().includes(search.toLowerCase())
  );

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);


  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Package className="h-6 w-6" /> Mahsulotlar
        </h1>
        <Button onClick={() => { resetForm(); setShowForm(true); }} className="bg-[#fa6705] hover:bg-[#e05a00]">
          <Plus className="h-4 w-4 mr-1" /> Qo'shish
        </Button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Nomi, barcode yoki kategoriya bo'yicha qidiring..."
          value={search}
          onChange={e => { setSearch(e.target.value); resetPage(); }}
          className="pl-10"
        />
      </div>

      {/* Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={e => { if (e.target === e.currentTarget) resetForm(); }}>
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold">{editingId ? "Mahsulotni tahrirlash" : "Yangi mahsulot qo'shish"}</h2>
              <Button size="icon" variant="ghost" onClick={resetForm}><X className="h-4 w-4" /></Button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-sm font-medium mb-1 block">Nomi *</label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Mahsulot nomi" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">Narxi (tan narx) *</label>
                  <Input type="number" value={form.costPrice} onChange={e => setForm(f => ({ ...f, costPrice: e.target.value }))} placeholder="0" />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">Sotuv narxi *</label>
                  <Input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="0" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">Kategoriya *</label>
                  <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                    <option value="">Kategoriyani tanlang</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">Yaroqlilik muddati</label>
                  <input type="date" value={form.expiryDate} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm [&::-webkit-calendar-picker-indicator]:order-1 [&::-webkit-calendar-picker-indicator]:ml-auto" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">Miqdori *</label>
                  <Input type="number" value={form.stock} onChange={e => setForm(f => ({ ...f, stock: e.target.value }))} placeholder="0" />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">Birlik *</label>
                  <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}>
                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">Qadoq turi</label>
                  <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.packUnit} onChange={e => setForm(f => ({ ...f, packUnit: e.target.value, packSize: e.target.value ? (f.packSize || "1") : "" }))}>
                    <option value="">Qadoqsiz</option>
                    {PACK_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">1 {form.packUnit || "qadoq"} = ? {form.unit}</label>
                  <Input type="number" value={form.packSize} onChange={e => setForm(f => ({ ...f, packSize: e.target.value }))}
                    placeholder="6" min="1" disabled={!form.packUnit} />
                </div>
              </div>
              {form.packUnit && form.packSize && (
                <p className="text-xs text-muted-foreground -mt-2">
                  1 {form.packUnit} = {form.packSize} {form.unit}. Bloklab ham donalab ham sotish mumkin.
                </p>
              )}
              <div>
                <label className="text-sm font-medium mb-1 block">Barcode / QR code</label>
                <div className="flex gap-1">
                  <Input value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} placeholder="Shtrix kod, barcode yoki QR code" className="flex-1" />
                  <Button type="button" size="icon" variant="outline" className="shrink-0" title="Barcode generatsiya"
                    onClick={generateBarcode}>
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                  {form.barcode && (
                    <>
                      <Button type="button" size="icon" variant="outline" className="shrink-0" title="Barcode ko'rish"
                        onClick={() => renderCodePreview(form.barcode, "barcode")}>
                        <Barcode className="h-3.5 w-3.5" />
                      </Button>
                      <Button type="button" size="icon" variant="outline" className="shrink-0" title="QR code ko'rish"
                        onClick={() => renderCodePreview(form.barcode, "qrcode")}>
                        <QrCode className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Tavsif</label>
                <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Qo'shimcha ma'lumot" />
              </div>
            </div>
            <div className="flex justify-end gap-2 p-5 border-t">
              <Button variant="outline" onClick={resetForm}>Bekor qilish</Button>
              <Button onClick={handleSubmit} className="bg-[#fa6705] hover:bg-[#e05a00]">
                {editingId ? "Saqlash" : "Qo'shish"}
              </Button>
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
                  <th className="text-right p-3 font-medium">Tan narx</th>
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
                          <button className="flex items-center gap-1 text-xs hover:text-[#fa6705] cursor-pointer"
                            onClick={() => renderCodePreview(p.barcode!)} title="Ko'rish">
                            <Barcode className="h-3 w-3" /> {p.barcode}
                          </button>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="p-3 text-right">{p.costPrice ? fmt(p.costPrice) : "—"}</td>
                    <td className="p-3 text-right font-medium">{fmt(p.price)}</td>
                    <td className="p-3">
                      {p.packUnit ? `${p.packSize} ${p.packUnit} × ${p.unit}` : p.unit}
                    </td>
                    <td className="p-3 text-right">{p.stock ?? "—"}</td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(p)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => handleDelete(p.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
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
              <Button onClick={downloadCode} className="bg-[#fa6705] hover:bg-[#e05a00]">
                <Download className="h-4 w-4 mr-2" /> PNG yuklab olish
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

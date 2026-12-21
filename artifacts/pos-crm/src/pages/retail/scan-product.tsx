import { useState, useRef, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Camera, Upload, X, Package, Save, RotateCcw,
  ImageIcon, Barcode, Tag, DollarSign, Layers,
} from "lucide-react";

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
  return res.json();
}

type FormData = {
  name: string;
  price: string;
  category: string;
  barcode: string;
  stock: string;
  description: string;
  imageUrl: string;
};

const INITIAL_FORM: FormData = {
  name: "",
  price: "",
  category: "",
  barcode: "",
  stock: "",
  description: "",
  imageUrl: "",
};

const CATEGORIES = [
  "Ichimliklar",
  "Sut mahsulotlari",
  "Non va pishiriqlar",
  "Go'sht va kolbasa",
  "Sabzavotlar",
  "Mevalar",
  "Konserva",
  "Yog' va souslar",
  "Shirin-shakarlar",
  "Gigiena",
  "Maishiy kimyo",
  "Boshqa",
];

export default function ScanProduct() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState<FormData>(INITIAL_FORM);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedProducts, setSavedProducts] = useState<{ id: number; name: string }[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const venueId = user?.venueId;

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      toast({ title: "Kamera ochilmadi", description: "Brauzer kameraga ruxsat bermadi", variant: "destructive" });
    }
  }, [toast]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const capturePhoto = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);

    const MAX = 800;
    let w = canvas.width, h = canvas.height;
    if (w > h) { if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; } }
    else { if (h > MAX) { w = Math.round(w * MAX / h); h = MAX; } }

    const resized = document.createElement("canvas");
    resized.width = w;
    resized.height = h;
    resized.getContext("2d")!.drawImage(canvas, 0, 0, w, h);

    const dataUrl = resized.toDataURL("image/jpeg", 0.8);
    setCapturedImage(dataUrl);
    setForm(f => ({ ...f, imageUrl: dataUrl }));
    stopCamera();
  }, [stopCamera]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX = 800;
        let w = img.width, h = img.height;
        if (w > h) { if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; } }
        else { if (h > MAX) { w = Math.round(w * MAX / h); h = MAX; } }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
        setCapturedImage(dataUrl);
        setForm(f => ({ ...f, imageUrl: dataUrl }));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSave = async () => {
    if (!form.name || !form.price || !form.category || !venueId) {
      toast({ title: "Nomi, narxi va kategoriya kiritilishi shart", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const product = await apiFetch<{ id: number; name: string }>(`/api/venues/${venueId}/products`, {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          price: Number(form.price),
          category: form.category,
          barcode: form.barcode || undefined,
          stock: form.stock ? Number(form.stock) : undefined,
          description: form.description || undefined,
          imageUrl: form.imageUrl || undefined,
        }),
      });
      setSavedProducts(prev => [{ id: product.id, name: form.name }, ...prev]);
      toast({ title: `"${form.name}" saqlandi!` });
      setForm(INITIAL_FORM);
      setCapturedImage(null);
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setForm(INITIAL_FORM);
    setCapturedImage(null);
    stopCamera();
  };

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-bold text-foreground">Rasmdan mahsulot qo'shish</h1>
        <p className="text-sm text-muted-foreground mt-1">Mahsulot rasmini oling yoki yuklang, so'ng ma'lumotlarni to'ldiring</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left — Camera / Image */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Camera className="h-4 w-4" /> Mahsulot rasmi
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {cameraActive ? (
              <div className="relative">
                <video ref={videoRef} className="w-full rounded-lg border border-border" autoPlay muted playsInline />
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2">
                  <Button onClick={capturePhoto} className="bg-emerald-600 hover:bg-emerald-700 shadow-lg">
                    <Camera className="h-4 w-4 mr-2" /> Suratga olish
                  </Button>
                  <Button variant="outline" onClick={stopCamera} className="shadow-lg bg-card">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : capturedImage ? (
              <div className="relative">
                <img src={capturedImage} alt="Mahsulot" className="w-full rounded-lg border border-border" />
                <Button
                  size="icon"
                  variant="outline"
                  className="absolute top-2 right-2 h-8 w-8 bg-card"
                  onClick={() => { setCapturedImage(null); setForm(f => ({ ...f, imageUrl: "" })); }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="border-2 border-dashed border-border rounded-lg p-8 flex flex-col items-center gap-4">
                <ImageIcon className="h-16 w-16 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground text-center">Mahsulotni rasmga oling yoki fayl yuklang</p>
                <div className="flex gap-2">
                  <Button onClick={startCamera} variant="outline">
                    <Camera className="h-4 w-4 mr-2" /> Kamera
                  </Button>
                  <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
                    <Upload className="h-4 w-4 mr-2" /> Yuklash
                  </Button>
                </div>
              </div>
            )}
            <canvas ref={canvasRef} className="hidden" />
            <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileUpload} />
          </CardContent>
        </Card>

        {/* Right — Form */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4" /> Mahsulot ma'lumotlari
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label className="flex items-center gap-1.5"><Tag className="h-3 w-3" /> Nomi *</Label>
              <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Mahsulot nomi" className="mt-1" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="flex items-center gap-1.5"><DollarSign className="h-3 w-3" /> Narxi *</Label>
                <Input type="number" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder="0" className="mt-1" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Layers className="h-3 w-3" /> Qoldiq</Label>
                <Input type="number" value={form.stock} onChange={e => setForm({ ...form, stock: e.target.value })} placeholder="0" className="mt-1" />
              </div>
            </div>

            <div>
              <Label>Kategoriya *</Label>
              <Select value={form.category} onValueChange={v => setForm({ ...form, category: v })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Tanlang" /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="flex items-center gap-1.5"><Barcode className="h-3 w-3" /> Barcode (shtrix-kod)</Label>
              <Input value={form.barcode} onChange={e => setForm({ ...form, barcode: e.target.value })} placeholder="4901234567890" className="mt-1" />
            </div>

            <div>
              <Label>Izoh</Label>
              <Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Qo'shimcha ma'lumot (ixtiyoriy)" className="mt-1" />
            </div>

            <div className="flex gap-2 pt-2">
              <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" onClick={handleSave} disabled={saving || !form.name || !form.price || !form.category}>
                <Save className="h-4 w-4 mr-2" /> {saving ? "Saqlanmoqda..." : "Saqlash"}
              </Button>
              <Button variant="outline" onClick={resetForm}>
                <RotateCcw className="h-4 w-4 mr-2" /> Tozalash
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recently saved */}
      {savedProducts.length > 0 && (
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">So'nggi qo'shilgan mahsulotlar</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {savedProducts.map(p => (
                <div key={p.id} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-500 text-sm">
                  <Package className="h-3 w-3" />
                  {p.name}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api";
import { ProductPhoto } from "./product-photo";
import { tr } from "@/lib/i18n";

const SIDE = 900, LIMIT = 600_000; // serverdagi chegara 700 KB

/** Rasmni brauzerning o'zida kichraytiradi: telefon kamerasining bir necha MB rasmi 100-200 KB bo'ladi. */
export async function shrinkPhoto(file: File, side = SIDE): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error(tr("Bu rasmni ochib bo'lmadi. JPEG yoki PNG rasm tanlang")); });
    return toJpeg(img, img.naturalWidth, img.naturalHeight, side);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toJpeg(source: CanvasImageSource, width: number, height: number, side: number): string {
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // shaffof PNG qora bo'lib qolmasin
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.65, 0.45]) {
    const out = canvas.toDataURL("image/jpeg", quality);
    if (out.length * 0.75 <= LIMIT) return out;
  }
  throw new Error(tr("Rasm juda katta. Boshqasini tanlang"));
}

/** Kompyuter kamerasi. Brauzer uni faqat https yoki localhost'da beradi, boshqa joyda tugmasi ko'rinmaydi. */
function Webcam({ side, onShot, onError, onClose }: { side: number; onShot: (image: string) => void; onError: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null), fail = useRef(onError);
  const [ready, setReady] = useState(false);
  fail.current = onError;
  useEffect(() => {
    let stream: MediaStream | undefined, closed = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } }).then(s => {
      stream = s;
      if (closed) return s.getTracks().forEach(t => t.stop());
      video.current!.srcObject = s;
    }).catch((e: Error) => { if (!closed) fail.current(e.name === "NotAllowedError" ? tr("Kameraga ruxsat berilmagan. Uni brauzer sozlamasida yoqing") : tr("Kamera topilmadi. Rasmni galereyadan tanlang")); });
    return () => { closed = true; stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  return (
    <div className="space-y-2">
      <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} className="aspect-square w-full max-w-64 rounded-xl border border-border bg-black object-cover" />
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={!ready} onClick={() => {
          // Ko'rinib turgan kvadratning o'zi olinadi
          const v = video.current!, size = Math.min(v.videoWidth, v.videoHeight), canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          canvas.getContext("2d")!.drawImage(v, (v.videoWidth - size) / 2, (v.videoHeight - size) / 2, size, size, 0, 0, size, size);
          onShot(toJpeg(canvas, size, size, side));
        }}><Camera className="mr-1 h-4 w-4" />{" "}{tr("Suratga olish")}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}><X className="mr-1 h-4 w-4" />{" "}{tr("Yopish")}</Button>
      </div>
    </div>
  );
}

export const uploadPhoto = (venueId: number, productId: number, image: string | null) =>
  apiFetch(`/api/venues/${venueId}/products/${productId}/image`, image ? { method: "PUT", body: JSON.stringify({ image }) } : { method: "DELETE" });

/** Galereyadan tanlash yoki kamera bilan olish. Rasm majburiy emas. `side` rasmning eng uzun tomoni, pikselda. */
export function PhotoInput({ value, category, cafe, onChange, canRemove = true, side = SIDE, compact }: {
  value: string | null; category: string; cafe?: boolean; onChange: (image: string | null) => void; canRemove?: boolean; side?: number; /** Faqat katakcha: tugmalari bosilganda ochiladi */ compact?: boolean;
}) {
  const gallery = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [webcam, setWebcam] = useState(false);
  const phone = window.matchMedia("(pointer: coarse)").matches; // telefonda o'zining kamera ilovasi ochiladi
  const hasCamera = phone || !!navigator.mediaDevices?.getUserMedia;
  const pick = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = ""; // o'sha faylni qayta tanlash ham ishlasin
    if (!file) return;
    setBusy(true);
    setError("");
    try { onChange(await shrinkPhoto(file, side)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const shoot = () => { setError(""); if (phone) camera.current?.click(); else setWebcam(true); };
  const cam = webcam && <Webcam side={side} onClose={() => setWebcam(false)} onShot={image => { setWebcam(false); onChange(image); }} onError={text => { setWebcam(false); setError(text); }} />;
  return (
    <div>
      {compact ? (
        <>
          <Dialog open={webcam} onOpenChange={setWebcam}>
            <DialogContent className="w-auto"><DialogTitle className="pr-6 text-base">{tr("Rasmga olish")}</DialogTitle><DialogDescription className="sr-only">{tr("Mahsulot rasmi")}</DialogDescription>{cam}</DialogContent>
          </Dialog>
          <DropdownMenu>
            <DropdownMenuTrigger disabled={busy} aria-label={tr("Mahsulot rasmi")} className="group relative block h-[88px] w-20 overflow-hidden sm:w-[88px] rounded-xl border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ProductPhoto url={value} category={category} cafe={cafe} alt={tr("Mahsulot rasmi")} />
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/60 py-0.5 text-[11px] font-medium text-white"><Camera className="h-3 w-3" />{busy ? "..." : tr("Rasm")}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {hasCamera && <DropdownMenuItem onSelect={shoot}><Camera className="mr-2 h-4 w-4" />{tr("Rasmga olish")}</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => gallery.current?.click()}><ImagePlus className="mr-2 h-4 w-4" />{tr("Galereyadan")}</DropdownMenuItem>
              {value && canRemove && <DropdownMenuItem className="text-red-500" onSelect={() => onChange(null)}><Trash2 className="mr-2 h-4 w-4" />{tr("Olib tashlash")}</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      ) : <>
      {cam}
      <div className={webcam ? "hidden" : "flex items-center gap-3"}>
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-border"><ProductPhoto url={value} category={category} cafe={cafe} alt={tr("Mahsulot rasmi")} /></div>
        <div className="flex flex-wrap gap-2">
          {hasCamera && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={shoot}><Camera className="mr-1 h-4 w-4" />{" "}{tr("Rasmga olish")}</Button>}
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => gallery.current?.click()}><ImagePlus className="mr-1 h-4 w-4" /> {busy ? tr("Tayyorlanmoqda...") : tr("Galereyadan")}</Button>
          {value && canRemove && <Button type="button" size="sm" variant="ghost" className="text-red-500" onClick={() => onChange(null)}><Trash2 className="mr-1 h-4 w-4" />{" "}{tr("Olib tashlash")}</Button>}
        </div>
      </div>
      </>}
      <input ref={gallery} type="file" accept="image/*" hidden aria-label={tr("Rasm fayli")} onChange={e => pick(e.target)} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={e => pick(e.target)} />
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}

/** Ro'yxatdagi mahsulotga tez rasm qo'yish. */
export function PhotoDialog({ venueId, product, canRemove, onClose, onSaved }: {
  venueId: number; product: { id: number; name: string; category: string; imageUrl: string | null }; canRemove: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [image, setImage] = useState(product.imageUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try { await uploadPhoto(venueId, product.id, image); onSaved(); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogTitle className="pr-6">{product.name}</DialogTitle>
        <DialogDescription>{tr("Rasm onlayn do'kon va Telegram botda mijozlarga ko'rinadi.")}</DialogDescription>
        <PhotoInput value={image} category={product.category} onChange={setImage} canRemove={canRemove} />
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <Button disabled={busy || image === product.imageUrl} onClick={save}>{busy ? tr("Saqlanmoqda...") : tr("Saqlash")}</Button>
      </DialogContent>
    </Dialog>
  );
}

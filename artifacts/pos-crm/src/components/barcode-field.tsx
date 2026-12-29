import { useEffect, useRef, useState, type RefObject } from "react";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { Barcode, Download, QrCode, RefreshCw, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { tr } from "@/lib/i18n";

type CodeType = "barcode" | "qrcode";

/** Kodi yo'q mahsulotga: 200 bilan boshlanadigan kodlar do'konning ichki kodlari uchun ajratilgan. */
export const newBarcode = () => "200" + String(Date.now()).slice(-10);
const typeOf = (code: string): CodeType => (code.length > 20 || /[a-zA-Z:/]/.test(code) ? "qrcode" : "barcode");

/** Oyna ichida turadi: oyna o'z ichini kechroq chizadi, tashqaridagi effekt canvas'ni topolmaydi. */
function CodeCanvas({ code, type, canvas, onFail }: { code: string; type: CodeType; canvas: RefObject<HTMLCanvasElement | null>; onFail: () => void }) {
  useEffect(() => {
    try {
      if (type === "barcode") JsBarcode(canvas.current, code, { format: "CODE128", width: 2, height: 80, displayValue: true, fontSize: 16, margin: 10 });
      else QRCode.toCanvas(canvas.current, code, { width: 200, margin: 2 }).catch(onFail);
    } catch { onFail(); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- kod yoki tur o'zgarsa key bilan qaytadan ochiladi
  return <canvas ref={canvas} className="max-w-full" />;
}

/** Kodning rasmi: ko'rish va PNG qilib yuklab olish. */
export function CodeDialog({ code, type, onClose }: { code: string; type?: CodeType; onClose: () => void }) {
  const [shown, setShown] = useState<CodeType>(type ?? typeOf(code));
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const download = () => {
    const link = document.createElement("a");
    link.download = `${shown}-${code}.png`;
    link.href = canvas.current!.toDataURL("image/png");
    link.click();
  };
  const other = shown === "barcode" ? "qrcode" : "barcode";
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogTitle className="break-all pr-6">{shown === "qrcode" ? tr("QR Code") : tr("Barcode")}: {code}</DialogTitle>
        <DialogDescription className="sr-only">{tr("Kodning rasmi")}</DialogDescription>
        <div className="flex justify-center overflow-x-auto rounded-lg bg-white p-4">
          {failed ? <p className="text-sm text-red-600">{tr("Bu matndan kod chizib bo'lmaydi")}</p> : <CodeCanvas key={shown} code={code} type={shown} canvas={canvas} onFail={() => setFailed(true)} />}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={() => { setFailed(false); setShown(other); }}>{other === "qrcode" ? <QrCode className="mr-2 h-4 w-4" /> : <Barcode className="mr-2 h-4 w-4" />}{other === "qrcode" ? tr("QR Code") : tr("Barcode")}</Button>
          <Button disabled={failed} onClick={download}><Download className="mr-2 h-4 w-4" />{tr("PNG yuklab olish")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Shtrix-kod maydoni: skaner kodni yozib Enter bosadi (`onScan`), kodi yo'q mahsulotga ↻ tugmasi kod yaratadi. */
export function BarcodeField({ value, onChange, onScan, autoFocus, compact, invalid }: { value: string; onChange: (code: string) => void; onScan?: (code: string) => void; autoFocus?: boolean; /** Tugmalari maydonning ichida, izohsiz */ compact?: boolean; invalid?: boolean }) {
  const [shown, setShown] = useState<CodeType | null>(null);
  const button = (title: string, icon: React.ReactNode, onClick: () => void) =>
    <Button type="button" size="icon" variant="outline" className="h-9 w-9 shrink-0" title={title} aria-label={title} onClick={onClick}>{icon}</Button>;
  if (compact) return (
    <div className="relative">
      <ScanLine className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
      <Input id="barcode" aria-label={tr("Barcode / QR code")} aria-invalid={invalid} autoFocus={autoFocus} autoComplete="off" value={value} onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && onScan && value.trim()) { e.preventDefault(); onScan(value); } }}
        placeholder={tr("Shtrix-kod")} className={`h-10 bg-input pl-8 ${value ? "pr-[68px]" : "pr-28"} ${invalid ? "border-red-500" : "border-input"}`} />
      <div className="absolute right-1 top-1 flex gap-0.5">
        {value && <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title={tr("Barcode")} aria-label={tr("Barcode")} onClick={() => setShown("barcode")}><Barcode className="h-4 w-4" /></Button>}
        <Button type="button" size={value ? "icon" : "sm"} variant="ghost" className={value ? "h-8 w-8" : "h-8 px-2 text-xs text-primary"} title={tr("Generatsiya")} aria-label={tr("Generatsiya")} onClick={() => onChange(newBarcode())}>
          <RefreshCw className={value ? "h-3.5 w-3.5" : "mr-1 h-3 w-3"} />{!value && tr("Kod yaratish")}
        </Button>
      </div>
      {shown && <CodeDialog code={value} type={shown} onClose={() => setShown(null)} />}
    </div>
  );
  return (
    <div>
      <label htmlFor="barcode" className="mb-1 block text-xs font-medium text-muted-foreground">{tr("Barcode / QR code")}</label>
      <div className="flex gap-1.5">
        <div className="relative min-w-0 flex-1">
          {onScan && <ScanLine className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />}
          <Input id="barcode" autoFocus={autoFocus} autoComplete="off" value={value} onChange={e => onChange(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && onScan && value.trim()) { e.preventDefault(); onScan(value); } }}
            placeholder={onScan ? tr("Skanerlang yoki kodni yozing") : tr("Shtrix kod, barcode yoki QR code")} className={`h-9 border-input bg-input ${onScan ? "pl-9" : ""}`} />
        </div>
        {button(tr("Generatsiya"), <RefreshCw className="h-3.5 w-3.5" />, () => onChange(newBarcode()))}
        {value && button(tr("Barcode"), <Barcode className="h-3.5 w-3.5" />, () => setShown("barcode"))}
        {value && button(tr("QR code"), <QrCode className="h-3.5 w-3.5" />, () => setShown("qrcode"))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{tr("Barcode mavjud bo'lmagan mahsulotlarga ↻ tugmasi orqali barcode generatsiya qilinadi")}</p>
      {shown && <CodeDialog code={value} type={shown} onClose={() => setShown(null)} />}
    </div>
  );
}

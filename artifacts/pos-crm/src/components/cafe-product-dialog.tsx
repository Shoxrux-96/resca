import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getListProductsQueryKey, type Product as MenuProduct } from "@workspace/api-client-react";
import { AlertTriangle, Carrot, ChevronDown, UtensilsCrossed, X } from "lucide-react";
import { BarcodeField } from "@/components/barcode-field";
import { PhotoInput, uploadPhoto } from "@/components/product-photo-input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { byWeight, DISH_CATEGORIES, DISH_UNITS, dishCategory, RAW_CATEGORIES, SCALE_UNITS, STOCK_UNITS, stockCategory, withRu, type InvItem } from "@/lib/cafe-catalog";
import { exactSum, formatNumber } from "@/lib/money";
import { barcodeToSave, findByScan, parseGs1 } from "@/lib/scan-code";
import { isCountUnit, splitPacks } from "@/lib/stock";
import { tr, trv } from "@/lib/i18n";

export type Kind = "ready" | "raw";
export type Product = MenuProduct & {
  barcode?: string | null; stock?: number | null; unit?: string; isScale?: boolean; costPrice?: number; packUnit?: string | null; packSize?: number;
  expiryDate?: string | null; manufacturer?: string | null; country?: string | null; productionDate?: string | null; lotNumber?: string | null;
};
/** Ochiladigan narsa: menyudagi mahsulot, ombordagi yozuv yoki yangisi (`kind`, skanerlangan `code`). */
export type Target = { product?: Product; item?: InvItem; kind?: Kind; code?: string };
type RecipeRow = { inventoryItemId: number; name: string; unit: string; quantity: string };

export const directItem = (items: InvItem[], product?: Product) => items.find(i => i.itemType === "direct" && i.name === product?.name);
/** Kod qaysi mahsulotga yozilgani. */
export function byCode(products: Product[], items: InvItem[], code: string): Target | undefined {
  const product = findByScan(products, code);
  if (product) return { product, item: directItem(items, product) };
  const item = findByScan(items, code);
  return item && { item, product: item.itemType === "direct" ? products.find(p => p.name === item.name) : undefined };
}

const SELECT = "flex h-9 w-full rounded-md border bg-input px-3 py-1.5 text-sm";
const LABEL = "mb-1 block text-xs font-medium text-muted-foreground";
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block min-w-0"><span className={LABEL}>{label}</span>{children}</label>;
const text = (n?: number | null) => (n ? String(n) : "");

function start({ product: p, item: i, kind, code = "" }: Target) {
  const from = i ?? p, size = Number(from?.packSize ?? 1), raw = i ? i.itemType !== "direct" : kind === "raw";
  const left = i ? splitPacks({ stock: i.quantity, isScale: i.isScale, packUnit: i.packUnit, packSize: size }) : null;
  const gs1 = parseGs1(code);
  return {
    kind: (raw ? "raw" : "ready") as Kind,
    // Tayyor mahsulot ombordan ikki xil ayiriladi: o'zi sanaladi (ichimlik) yoki retseptidagi masalliqlar
    counted: !raw && (!!i || !p),
    name: from?.name ?? "", category: (p ?? i)?.category ?? "", barcode: i?.barcode ?? p?.barcode ?? barcodeToSave(code),
    // Eski masalliqlarda tarozi belgisi yo'q edi, kg bilan turgani o'lchanadigan hisoblanadi
    isScale: p ? !!p.isScale : !!i && (!!i.isScale || (raw && byWeight(i.unit))),
    price: p ? String(p.price) : text(i?.sellPrice), costPrice: text(from?.costPrice),
    unit: from?.unit ?? (raw || !p ? "dona" : DISH_UNITS[0]), packUnit: size > 1 ? from?.packUnit ?? "" : "", packSize: String(size),
    stock: i ? String(left ? left.packs : i.quantity) : "", loose: left?.loose ? String(left.loose) : "", minQuantity: text(i?.minQuantity),
    expiryDate: from?.expiryDate ?? gs1?.expiryDate ?? "", productionDate: from?.productionDate ?? gs1?.productionDate ?? "", lotNumber: from?.lotNumber ?? gs1?.lot ?? "",
    manufacturer: from?.manufacturer ?? "", country: from?.country ?? "", description: p?.description ?? "", isAvailable: p?.isAvailable ?? true,
  };
}
type Form = ReturnType<typeof start>;

const sizeOf = (f: Form) => (!f.isScale && f.packUnit && Number(f.packSize) > 1 ? Number(f.packSize) : 1);
const totalOf = (f: Form) => Number((Number(f.stock || 0) * sizeOf(f) + (sizeOf(f) > 1 ? Number(f.loose || 0) : 0)).toFixed(7));

/** Kafe mahsulotini qo'shish va tahrirlash: tayyor mahsulot yoki masalliq. Do'kondagi oyna (pages/retail/products.tsx) bilan bir xil ko'rinishda. */
export function CafeProductDialog({ target, products, items, onOpen, onClose, onSaved }: {
  target: Target; products: Product[]; items: InvItem[]; /** Skanerlangan kod boshqa mahsulotniki bo'lsa, o'shani ochadi */ onOpen: (t: Target) => void; onClose: () => void; onSaved?: (kind: Kind) => void;
}) {
  const { user } = useAuth(), venueId = user?.venueId ?? 0, base = `/api/venues/${venueId}`;
  const qc = useQueryClient(), { toast } = useToast();
  const { product, item } = target, editing = !!(product || item);
  const [form, setForm] = useState(() => start(target));
  const oldPhoto = product?.imageUrl ?? item?.imageUrl ?? null;
  const [photo, setPhoto] = useState<string | null>(oldPhoto);
  const [saving, setSaving] = useState(false);
  const running = useRef(false); // ikki marta bosilsa ham bitta mahsulot ochiladi
  const nameRef = useRef<HTMLInputElement>(null);
  const [recipe, setRecipe] = useState<RecipeRow[] | null>(product ? null : []);

  const raw = form.kind === "raw", inStock = raw || form.counted;
  const set = (patch: Partial<Form>) => { setError(null); setForm(f => ({ ...f, ...patch })); };
  const saved = useQuery({
    queryKey: ["product-recipe", venueId, product?.id], enabled: !!product, staleTime: 0, gcTime: 0,
    queryFn: () => apiFetch<{ inventoryItemId: number; inventoryItemName: string | null; unit: string | null; quantity: number }[]>(`${base}/products/${product!.id}/recipe`),
  });
  const rows = recipe ?? saved.data?.map(r => ({ inventoryItemId: r.inventoryItemId, name: r.inventoryItemName ?? "", unit: r.unit ?? "", quantity: String(r.quantity) })) ?? [];
  const materials = items.filter(i => i.itemType !== "direct" && !rows.some(r => r.inventoryItemId === i.id));

  const clash = form.barcode.trim() ? byCode(products.filter(p => p.id !== product?.id), items.filter(i => i.id !== item?.id), form.barcode) : undefined;
  // Turi kategoriyadan bilinadi (osh pishiriladi, cola tayyor olinadi); hodim o'zi tanlagan yoki kodni skanerlagan bo'lsa, tegilmaydi
  const auto = useRef(!target.code);
  const pickCategory = (category: string) => {
    const cooked = DISH_CATEGORIES.find(c => c.value === category)?.cooked;
    if (!editing && !raw && auto.current && !rows.length && !form.stock && cooked === form.counted) reshape({ category, counted: !cooked });
    else set({ category });
  };
  const scanned = (code: string) => {
    auto.current = false;
    const gs1 = parseGs1(code), barcode = barcodeToSave(code);
    if (!barcode) return void toast({ title: tr("Bu kod mahsulotga yozilmaydi. Shtrix-kodini skanerlang"), variant: "destructive" });
    setForm(f => ({
      ...f, barcode, lotNumber: gs1?.lot ?? f.lotNumber, productionDate: gs1?.productionDate ?? f.productionDate, expiryDate: gs1?.expiryDate ?? f.expiryDate,
      // Zavod kodi bor narsa tayyor holda sotib olingan: retsept emas, o'zi sanaladi
      ...(!editing && f.kind === "ready" && !f.counted && !rows.length && { counted: true, unit: f.isScale ? f.unit : "dona" }),
    }));
    nameRef.current?.focus();
  };

  const units = form.isScale ? SCALE_UNITS : (inStock ? STOCK_UNITS : DISH_UNITS).filter(u => !byWeight(u));
  const unitFor = (f: Form) => (f.isScale ? "kg" : f.kind === "raw" || f.counted ? "dona" : DISH_UNITS[0]);
  const reshape = (patch: Partial<Form>) => { setError(null); setForm(f => { const next = { ...f, ...patch }; return { ...next, unit: unitFor(next) }; }); };
  /** Tahrirlashda qadoq o'zgarsa ombordagi jami miqdor o'zgarmaydi, faqat yangi qadoqqa qayta bo'linadi. */
  const setPack = (patch: Partial<Form>) => setForm(f => {
    const next = { ...f, ...patch };
    if (!editing) return next;
    const stock = totalOf(f), split = splitPacks({ stock, isScale: next.isScale, packUnit: next.packUnit, packSize: Number(next.packSize) || 1 });
    return { ...next, stock: String(split ? split.packs : stock), loose: split?.loose ? String(split.loose) : "" };
  });

  type Key = "barcode" | "name" | "category" | "price" | "unit" | "stock";
  const [error, setError] = useState<{ key: Key; text: string } | null>(null);
  const problem = (): { key: Key; text: string } | null => {
    if (clash) return { key: "barcode", text: tr("Bu kod \"{0}\" mahsulotiga yozilgan", (clash.product ?? clash.item)!.name) };
    if (!form.name.trim()) return { key: "name", text: tr("Mahsulot nomini yozing") };
    if (!form.category) return { key: "category", text: tr("Kategoriyani tanlang") };
    if (!raw && !(Number(form.price) > 0)) return { key: "price", text: tr("Sotuv narxini yozing") };
    if (byWeight(form.unit) && !form.isScale && form.unit !== (item ?? product)?.unit) return { key: "unit", text: tr("{0} bilan sotiladigan mahsulotga ⚖ Tarozini yoqing", trv(form.unit)) };
    if (inStock && !form.isScale && isCountUnit(form.unit) && totalOf(form) !== item?.quantity && [form.stock, form.loose, totalOf(form)].some(v => !Number.isInteger(Number(v || 0))))
      return { key: "stock", text: tr("\"{0}\" kasr bo'lmaydi. Tarozida sotilsa, tarozi belgisini yoqing", trv(form.unit)) };
    return null;
  };

  const save = async () => {
    if (running.current) return;
    const wrong = problem();
    setError(wrong);
    if (wrong) return;
    const quantity = totalOf(form), untouched = item && quantity === item.quantity; // oyna ochiq turganda sotilgani qayta tiklanib qolmasin
    const common = { name: form.name.trim(), category: form.category, unit: form.unit, barcode: form.barcode.trim() || null, isScale: form.isScale };
    const store = {
      costPrice: Number(form.costPrice || 0), minQuantity: Number(form.minQuantity || 0), packUnit: form.packUnit || null, packSize: form.packUnit ? Number(form.packSize) || 1 : 1,
      expiryDate: form.expiryDate || null, productionDate: form.productionDate || null, lotNumber: form.lotNumber.trim() || null, manufacturer: form.manufacturer.trim() || null, country: form.country.trim() || null,
    };
    const send = <T,>(path: string, id: number | undefined, body: object) => apiFetch<T>(`${base}/${path}${id ? `/${id}` : ""}`, { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
    running.current = true;
    setSaving(true);
    try {
      if (raw) {
        await send("inventory", item?.id, { ...common, ...store, itemType: "ingredient", ...(!untouched && { quantity }), ...(photo !== oldPhoto && { imageUrl: photo }) });
      } else {
        const done = await send<Product>("products", product?.id, {
          ...common, price: Number(form.price), description: form.description.trim() || null, isAvailable: form.isAvailable, ...(form.counted && { ...store, ...((!untouched || !product) && { stock: quantity }) }),
        });
        // Mahsulot saqlangan: retsept yoki rasm o'tmasa, forma qayta yuborilib ikkinchisi ochilib qolmasin
        const failed = (title: string) => (e: Error) => { toast({ title, description: e.message, variant: "destructive" }); };
        const parts = rows.filter(r => Number(r.quantity) > 0).map(r => ({ inventoryItemId: r.inventoryItemId, quantity: Number(r.quantity) }));
        if (!form.counted && recipe && (product || parts.length))
          await apiFetch(`${base}/products/${done.id}/recipe`, { method: "PUT", body: JSON.stringify(parts) }).catch(failed(tr("Mahsulot saqlandi, retsepti saqlanmadi")));
        if (photo !== (product?.imageUrl ?? null)) await uploadPhoto(venueId, done.id, photo).catch(failed(tr("Mahsulot saqlandi, rasm yuklanmadi")));
      }
      toast({ title: editing ? tr("Mahsulot yangilandi") : tr("Mahsulot qo'shildi") });
      onSaved?.(form.kind);
      onClose();
    } catch (e) {
      setError({ key: "name", text: (e as Error).message });
    } finally {
      running.current = false;
      setSaving(false);
      qc.invalidateQueries({ queryKey: getListProductsQueryKey(venueId) });
      for (const key of ["inventory", "inventory-tx", "inventory-alerts", "product-expenses", "finance-summary", "finance-chart"]) qc.invalidateQueries({ queryKey: [key, venueId] });
    }
  };

  const bad = (key: string) => (error?.key === key ? "border-red-500" : "border-input");
  const input = (label: string, key: "price" | "costPrice" | "stock" | "loose" | "minQuantity" | "manufacturer" | "country" | "lotNumber" | "expiryDate" | "productionDate" | "description", type = "text", extra: React.ComponentProps<typeof Input> = {}, suffix = "") => (
    <Field label={label}>
      <span className="relative block">
        <Input type={type} {...(type === "number" && { min: 0, step: "any", placeholder: "0" })} aria-invalid={error?.key === key} value={form[key]} onChange={e => set({ [key]: e.target.value })} className={`h-9 bg-input ${bad(key)} ${suffix ? "pr-12" : ""}`} {...extra} />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>}
      </span>
    </Field>
  );
  const choice = (label: string, value: string, options: { value: string; label: string; cooked?: boolean }[], onChange: (v: string) => void, empty?: string, className = "border-input") => (
    <select aria-label={label} className={`${SELECT} ${className}`} value={value} onChange={e => onChange(e.target.value)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {(value && !options.some(o => o.value === value) ? [{ value, label: raw ? stockCategory(value) : trv(value) }, ...options] : options).filter(o => o.cooked === undefined).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      {[true, false].map(cooked => { const group = options.filter(o => o.cooked === cooked); return group.length > 0 && <optgroup key={String(cooked)} label={cooked ? tr("Oshxonada pishiriladi") : tr("Tayyor holda sotiladi")}>{group.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>; })}
      {options === unitOptions && !form.isScale && <option disabled>{tr("kg, gr: ⚖ Tarozini yoqing")}</option>}
    </select>
  );
  const asOptions = (list: string[]) => list.map(value => ({ value, label: trv(value) }));
  const unitOptions = asOptions(units);
  const categories = raw ? RAW_CATEGORIES.map(c => ({ value: c.value, label: withRu(c) }))
    : [...DISH_CATEGORIES, ...[...new Set(products.map(p => p.category))].filter(c => !DISH_CATEGORIES.some(d => d.value === c)).map(dishCategory)].map(c => ({ value: c.value, label: withRu(c), cooked: c.cooked }));
  /** Ikki tugmali tanlov. */
  const pair = <T,>(label: string, value: T, options: readonly { value: T; label: string; hint: string; icon?: typeof Carrot }[], onChange: (v: T) => void) => (
    <div role="radiogroup" aria-label={label} className="grid h-9 grid-cols-2 gap-1 rounded-lg bg-muted p-1">
      {options.map(({ value: v, label: name, hint, icon: Icon }) => (
        <button key={name} type="button" role="radio" aria-checked={v === value} title={hint} onClick={() => { if (v !== value) onChange(v); }}
          className={`flex min-w-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-sm font-medium transition-colors ${v === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          {Icon && <Icon className={`hidden h-4 w-4 shrink-0 sm:block ${v === value ? "text-primary" : ""}`} />}<span className="truncate">{name}</span>
        </button>
      ))}
    </div>
  );
  const cost = Number(form.costPrice), price = Number(form.price), packed = sizeOf(form) > 1;
  const [more, setMore] = useState(false);
  const filled = [inStock && form.packUnit, inStock && form.expiryDate, inStock && form.productionDate, inStock && form.manufacturer.trim(), inStock && form.country.trim(), inStock && form.lotNumber.trim(), !raw && form.description.trim()].filter(Boolean).length;
  const priceField = input(tr("Sotuv narx ({0}) *", /^\d/.test(form.unit) ? trv(form.unit) : `1 ${trv(form.unit)}`), "price", "number", {}, tr("so'm"));
  const costField = input(tr("Tan narx (1 {0})", trv(form.unit)), "costPrice", "number", {}, tr("so'm"));

  return (
    <Dialog open onOpenChange={o => { if (!o && !saving) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100%-1.5rem)] max-w-md flex-col gap-0 overflow-hidden rounded-2xl border-border bg-card p-0 text-foreground" onOpenAutoFocus={e => { if (editing) e.preventDefault(); }}>
        <div className="flex shrink-0 items-baseline gap-2 px-4 pb-1 pr-12 pt-3.5">
          <DialogTitle className="text-base font-bold">{editing ? tr("Mahsulotni tahrirlash") : tr("Yangi mahsulot")}</DialogTitle>
          {editing && <span className="text-xs text-muted-foreground">{raw ? tr("Masalliqlar") : tr("Tayyor mahsulotlar")}</span>}
          <DialogDescription className="sr-only">{tr("Tayyor mahsulot yoki masalliq ma'lumotlari")}</DialogDescription>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 pb-3 pt-1.5">
          {/* Turi: saqlangan mahsulotniki almashmaydi, sotuvlari va kirimlari o'z joyida qoladi */}
          {!editing && pair<Kind>(tr("Mahsulot turi"), form.kind, [
            { value: "ready", label: tr("Tayyor mahsulotlar"), hint: tr("Kassada sotiladi"), icon: UtensilsCrossed },
            { value: "raw", label: tr("Masalliqlar"), hint: tr("Taom tayyorlashga ketadi"), icon: Carrot },
          ], kind => reshape({ kind, category: "", counted: kind === "ready" }))}

          {/* Rasm, kod, nomi va tarozi */}
          <div className="flex gap-2.5">
            <PhotoInput compact cafe side={raw ? 400 : undefined} value={photo} category={form.category} onChange={setPhoto} canRemove={user?.role === "admin" || !oldPhoto} />
            <div className="min-w-0 flex-1 space-y-2">
              <BarcodeField compact autoFocus={!editing} value={form.barcode} onChange={barcode => set({ barcode })} onScan={scanned} invalid={error?.key === "barcode"} />
              <div className="relative">
                <Input ref={nameRef} aria-label={tr("Mahsulot nomi")} aria-invalid={error?.key === "name"} value={form.name} onChange={e => set({ name: e.target.value })} placeholder={tr("Mahsulot nomi *")} className={`h-10 bg-input pr-20 ${bad("name")}`} />
                <button type="button" role="switch" aria-checked={form.isScale} aria-label={tr("Tarozi")} title={tr("Tarozida o'lchanadigan (kg, gr) mahsulotga ⚖ Tarozini yoqing")}
                  onClick={() => reshape({ isScale: !form.isScale, packUnit: "", packSize: "1", loose: "", stock: packed ? String(totalOf(form)) : form.stock })}
                  className={`absolute right-1 top-1 h-8 rounded-md border px-2 text-xs font-semibold transition-colors ${form.isScale ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-foreground hover:border-primary"}`}>{tr("⚖ Tarozi")}</button>
              </div>
            </div>
          </div>
          {clash && (
            <div role="alert" className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="min-w-0 flex-1">{tr("Bu kod \"{0}\" mahsulotiga yozilgan", (clash.product ?? clash.item)!.name)}</span>
              <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => onOpen(clash)}>{tr("Ochish")}</Button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className={!raw && editing && item ? "col-span-2" : "min-w-0"}><Field label={tr("Kategoriya *")}>{choice(tr("Kategoriya"), form.category, categories, pickCategory, tr("Tanlang..."), bad("category"))}</Field></div>
            {raw ? costField : !(editing && item) && (
              <div className="min-w-0"><span className={LABEL}>{tr("Qayerda tayyorlangan")}</span>
                {pair<boolean>(tr("Qayerda tayyorlangan"), form.counted, [
                  { value: true, label: tr("Tayyor"), hint: tr("Tayyor holda olib sotiladi: cola, sharbat, non, qatiq. Ombordan o'zi ayiriladi") },
                  { value: false, label: tr("Oshxonada"), hint: tr("Oshxonada pishiriladi: osh, salat, choy. Ombordan retseptidagi masalliqlar ayiriladi") },
                ], counted => { auto.current = false; reshape({ counted }); })}
              </div>
            )}
            {!raw && priceField}
            {!raw && (form.counted ? costField : <Field label={tr("Sotuv birligi")}>{choice(tr("Birlik"), form.unit, unitOptions, unit => set({ unit }), undefined, bad("unit"))}</Field>)}
            {inStock && (packed ? (
              <>
                {input(tr("Miqdori{0} *", `, ${trv(form.packUnit)}`), "stock", "number")}
                {input(tr("Yana ochiq {0}", trv(form.unit)), "loose", "number")}
                <Field label={tr("Birlik *")}>{choice(tr("Birlik"), form.unit, unitOptions, unit => set({ unit }), undefined, bad("unit"))}</Field>
              </>
            ) : (
              <Field label={tr("Miqdori{0} *", "")}>
                <span className="flex">
                  <Input type="number" min={0} step="any" placeholder="0" aria-invalid={error?.key === "stock"} value={form.stock} onChange={e => set({ stock: e.target.value })} className={`h-9 min-w-0 flex-1 rounded-r-none bg-input ${bad("stock")}`} />
                  {choice(tr("Birlik"), form.unit, unitOptions, unit => set({ unit }), undefined, `!w-[88px] shrink-0 rounded-l-none border-l-0 !px-2 ${bad("unit")}`)}
                </span>
              </Field>
            ))}
            {inStock && input(tr("Eng kami, {0}", trv(form.unit)), "minQuantity", "number", { title: tr("Shundan kam qolsa, ogohlantirish chiqadi") })}
          </div>
          {((form.counted && !raw && cost > 0 && price > cost) || (inStock && packed)) && (
            <p className="flex flex-wrap justify-between gap-x-3 text-xs">
              {form.counted && !raw && cost > 0 && price > cost && <span className="text-emerald-600">{tr("Foyda: {0} so'm ({1}%)", formatNumber(exactSum([price, -cost])), Number((((price - cost) / cost) * 100).toFixed(2)))}</span>}
              {inStock && packed && <span className="text-muted-foreground">{tr("Jami: {0} {1}", formatNumber(totalOf(form)), trv(form.unit))}</span>}
            </p>
          )}

          {!raw && !form.counted && (
            <div className="space-y-1.5 rounded-xl bg-muted/60 p-2.5">
              <span className="block text-xs font-medium text-muted-foreground">{tr("1 {0} uchun ketadigan masalliqlar", form.isScale ? trv(form.unit) : tr("porsiya"))}</span>
              {saved.isError && <p className="text-xs text-red-500">{tr("Retsept yuklanmadi")}</p>}
              {rows.map(row => (
                <div key={row.inventoryItemId} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground">{row.name}</span>
                  <Input type="number" min={0} step="any" aria-label={row.name} value={row.quantity} placeholder="0.3" className="h-8 w-20 border-input bg-input text-xs"
                    onChange={e => setRecipe(rows.map(r => (r === row ? { ...r, quantity: e.target.value } : r)))} />
                  <span className="w-8 text-xs text-muted-foreground">{trv(row.unit)}</span>
                  <button type="button" aria-label={tr("{0}: olib tashlash", row.name)} onClick={() => setRecipe(rows.filter(r => r !== row))} className="p-1 text-red-500 hover:text-red-400"><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              {materials.length > 0 && !saved.isError && !(product && saved.isLoading) && (
                <select aria-label={tr("+ Masalliq qo'shish...")} className={`${SELECT} border-input`} value="" onChange={e => { const m = materials.find(i => String(i.id) === e.target.value); if (m) setRecipe([...rows, { inventoryItemId: m.id, name: m.name, unit: m.unit, quantity: "" }]); }}>
                  <option value="">{tr("+ Masalliq qo'shish...")}</option>
                  {materials.map(i => <option key={i.id} value={i.id}>{tr("{0} ({1} {2} mavjud)", i.name, formatNumber(i.quantity), trv(i.unit))}</option>)}
                </select>
              )}
              {!rows.length && !materials.length && <p className="text-xs text-muted-foreground">{tr("Masalliq hali yo'q. Avval \"Masalliqlar\" turida mahsulot qo'shing.")}</p>}
            </div>
          )}

          {/* Kam to'ldiriladigan maydonlar yig'ilgan turadi */}
          <div>
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex h-9 w-full items-center gap-2 rounded-lg px-1 text-left text-sm font-medium text-foreground hover:text-primary">
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${more ? "rotate-180" : ""}`} />
              <span className="shrink-0">{tr("Qo'shimcha")}</span>
              {filled > 0 ? <span className="rounded-full bg-primary px-1.5 text-xs font-bold leading-5 text-primary-foreground">{filled}</span>
                : <span className="min-w-0 truncate text-xs font-normal text-muted-foreground">{inStock ? tr("qadoq, muddati, ishlab chiqaruvchi") : tr("tarkibi yoki izoh")}</span>}
            </button>
            {more && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {inStock && !form.isScale && (
                  <>
                    <Field label={tr("Qadoq turi")}>{choice(tr("Qadoq turi"), form.packUnit, asOptions(STOCK_UNITS.filter(u => u !== form.unit)), packUnit => setPack({ packUnit, packSize: packUnit ? form.packSize : "1" }), tr("Qadoqsiz"))}</Field>
                    <Field label={`1 ${trv(form.packUnit) || tr("qadoq")} = ? ${trv(form.unit)}`}>
                      <Input type="number" min="1" step="any" value={form.packSize} disabled={!form.packUnit} onChange={e => setPack({ packSize: e.target.value })} className="h-9 border-input bg-input" />
                    </Field>
                  </>
                )}
                {inStock && (
                  <>
                    {input(tr("Ishlab chiqarilgan sana"), "productionDate", "date")}
                    {input(tr("Yaroqlilik muddati"), "expiryDate", "date")}
                    {input(tr("Ishlab chiqaruvchi"), "manufacturer")}
                    {input(tr("Davlat"), "country")}
                    {input(tr("Partiya raqami"), "lotNumber")}
                  </>
                )}
                {!raw && <div className={inStock ? "" : "col-span-2"}>{input(tr("Tavsif (ixtiyoriy)"), "description", "text", { placeholder: tr("Taom haqida qisqacha ma'lumot") })}</div>}
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 border-t border-border px-4 py-3">
          {error && <p role="alert" className="pb-2 text-sm text-red-500">{error.text}</p>}
          <div className="flex items-center gap-3">
            {!raw && (
              <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm text-foreground">
                <Switch checked={form.isAvailable} onCheckedChange={isAvailable => set({ isAvailable })} />{tr("Sotuvda")}
              </label>
            )}
            <Button onClick={save} disabled={saving} className="h-10 flex-1 text-sm">{saving ? tr("Saqlanmoqda...") : editing ? tr("Saqlash") : tr("Qo'shish")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

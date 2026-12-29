import { formatMoney, formatNumber } from "@/lib/money";
import { useState } from "react";
import { byCode, CafeProductDialog, directItem, type Kind, type Product, type Target } from "@/components/cafe-product-dialog";
import { PosTabs } from "@/components/pos-card";
import { ProductPhoto } from "@/components/product-photo";
import { useListProducts, getListProductsQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Package, Pencil, Trash2, Search, Layers } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { dishCategory, stockCategory, type InvItem } from "@/lib/cafe-catalog";
import { barcodeToSave } from "@/lib/scan-code";
import { useToast } from "@/hooks/use-toast";
import { tr, trv, isUz } from "@/lib/i18n";

type ViewMode = "grid" | "list";

export default function AdminProducts() {
  const { user } = useAuth();
  const venueId = user?.venueId ?? 0;
  const { data, isLoading } = useListProducts(venueId, {
    query: { enabled: !!venueId, queryKey: getListProductsQueryKey(venueId) },
  });
  const products = data as Product[] | undefined;
  const qc = useQueryClient();
  const { toast } = useToast();

  const [kind, setKind] = useState<Kind>("ready");
  const [target, setTarget] = useState<Target | null>(null);
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const { data: items = [] } = useQuery({ queryKey: ["inventory", venueId], enabled: !!venueId, queryFn: () => apiFetch<InvItem[]>(`/api/venues/${venueId}/inventory`) });
  const raws = items.filter((i) => i.itemType !== "direct");
  const openCreate = (code?: string) => setTarget({ kind, code });
  const openEdit = (p: Product) => setTarget({ product: p, item: directItem(items, p) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListProductsQueryKey(venueId) });
    qc.invalidateQueries({ queryKey: ["inventory", venueId] });
  };
  /** Skaner kodni yozib Enter bosadi: bori ochiladi, yo'g'iga shu kod bilan yangi mahsulot oynasi. */
  const scanned = () => {
    const found = byCode(products ?? [], items, search);
    if (!found && !/^\d{8,14}$/.test(barcodeToSave(search))) return;
    setSearch("");
    if (found) setTarget(found);
    else openCreate(search);
  };

  const handleDelete = async (id: number, raw = false) => {
    if (!confirm(tr("O'chirishni tasdiqlaysizmi?"))) return;
    try {
      await apiFetch(`/api/venues/${venueId}/${raw ? "inventory" : "products"}/${id}`, { method: "DELETE" });
      toast({ title: tr("O'chirildi") });
    } catch (e) {
      toast({ title: tr("Xatolik"), description: (e as Error).message, variant: "destructive" });
    } finally {
      refresh();
    }
  };

  const q = search.trim().toLowerCase();
  const found = (p: { name: string; barcode?: string | null }) => !q || p.name.toLowerCase().includes(q) || !!p.barcode?.includes(q);
  const filtered = (products ?? []).filter((p) => {
    const matchSearch = found(p);
    const matchCat = filterCat === "all" || p.category === filterCat;
    return matchSearch && matchCat;
  });

  const usedCategories = [...new Set(products?.map((p) => p.category) ?? [])];
  const rawCategories = [...new Set(raws.map((i) => i.category))];
  const shownRaws = raws.filter((i) => found(i) && (filterCat === "all" || i.category === filterCat));
  const grouped = usedCategories
    .map((cat) => ({ cat, meta: dishCategory(cat), items: filtered.filter((p) => p.category === cat) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">{tr("Mahsulotlar")}</h1>
          <p className="text-muted-foreground text-sm mt-0.5">{tr("{0} ta mahsulot", (products?.length ?? 0) + raws.length)}</p>
        </div>
        <Button onClick={() => openCreate()} className="bg-primary hover:bg-primary/90 gap-2 shrink-0" size="sm">
          <Plus className="h-4 w-4" />{tr("Yangi mahsulot")}
        </Button>
      </div>

      <PosTabs className="flex sm:w-fit [&>button]:flex-auto" value={kind} onChange={(k) => { setKind(k); setFilterCat("all"); }} tabs={[
        { key: "ready", label: tr("Tayyor mahsulotlar"), badge: products?.length }, { key: "raw", label: tr("Masalliqlar"), badge: raws.length },
      ]} />

      {/* Toolbar */}
      <div className="flex gap-3 items-center flex-wrap">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") scanned(); }}
            placeholder={tr("Nomi yoki shtrix-kodi, skanerlash mumkin")}
            className="pl-9 bg-input border-input text-foreground h-9"
          />
        </div>
        <Select value={filterCat} onValueChange={(v) => setFilterCat(v)}>
          <SelectTrigger className="w-[180px] bg-input border-input h-9 text-sm">
            <SelectValue placeholder={tr("Barcha kategoriyalar")} />
          </SelectTrigger>
          <SelectContent className="bg-card border-border max-h-60 overflow-y-auto">
            <SelectItem value="all">{tr("Barcha kategoriyalar")}</SelectItem>
            {(kind === "raw" ? rawCategories : usedCategories).map((c) => <SelectItem key={c} value={c}>{kind === "raw" ? stockCategory(c) : dishCategory(c).label}</SelectItem>)}
          </SelectContent>
        </Select>
        {/* View mode */}
        <div className={`${kind === "raw" ? "hidden" : "flex"} gap-1 bg-muted rounded-md p-1`}>
          <button
            onClick={() => setViewMode("grid")}
            className={`px-2 py-1 rounded text-xs transition-colors ${viewMode === "grid" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {tr("Grid")}
          </button>
          <button
            onClick={() => setViewMode("list")}
            className={`px-2 py-1 rounded text-xs transition-colors ${viewMode === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {tr("Ro'yxat")}
          </button>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-52 bg-muted rounded-xl animate-pulse" />
          ))}
        </div>
      ) : kind === "raw" ? (
        <div className="space-y-1.5">
          {shownRaws.map((i) => <RawRow key={i.id} item={i} onEdit={() => setTarget({ item: i })} onDelete={() => handleDelete(i.id, true)} />)}
          {!shownRaws.length && <p className="py-12 text-center text-muted-foreground">{raws.length ? tr("Qidiruv bo'yicha natija topilmadi") : tr("Masalliq hali yo'q")}</p>}
        </div>
      ) : !products?.length ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 bg-muted rounded-2xl flex items-center justify-center mb-4">
            <Package className="h-8 w-8 text-muted-foreground" />
          </div>
          <p className="text-muted-foreground font-medium">{tr("Taomlar yo'q")}</p>
          <p className="text-muted-foreground text-sm mt-1">{tr("Birinchi taomni qo'shing")}</p>
          <Button onClick={() => openCreate()} className="mt-4 bg-primary hover:bg-primary/90 gap-2">
            <Plus className="h-4 w-4" />
            {tr("Qo'shish")}
          </Button>
        </div>
      ) : grouped.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">{tr("Qidiruv bo'yicha natija topilmadi")}</div>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ cat, meta, items }) => (
            <div key={cat}>
              {/* Category header */}
              <div className="flex items-center gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-lg">{meta.label.split(" ")[0]}</span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{meta.label.slice(meta.label.indexOf(" ") + 1)}</h3>
                    {isUz && meta.ru && <p className="text-xs text-muted-foreground">{meta.ru}</p>}
                  </div>
                </div>
                <Badge variant="outline" className={`text-xs ${meta.color}`}>{tr("{0} ta", items.length)}</Badge>
                <div className="h-px flex-1 bg-muted" />
              </div>

              {viewMode === "grid" ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {items.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      catMeta={meta}
                      onEdit={openEdit}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {items.map((p) => (
                    <ProductRow
                      key={p.id}
                      product={p}
                      catMeta={meta}
                      onEdit={openEdit}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {target && <CafeProductDialog key={`${target.product?.id}-${target.item?.id}`} target={target} products={products ?? []} items={items} onOpen={setTarget} onClose={() => setTarget(null)} onSaved={(k) => { if (k !== kind) { setKind(k); setFilterCat("all"); } }} />}
    </div>
  );
}

/* ── Product Card (Grid view) ──────────────────────────── */
function ProductCard({ product: p, catMeta, onEdit, onDelete }: {
  product: Product;
  catMeta: { label: string; color: string };
  onEdit: (p: Product) => void;
  onDelete: (id: number) => void;
}) {
  const stock = p.stock;

  return (
    <div className={`group relative bg-card border rounded-xl overflow-hidden transition-all hover:border-border hover:shadow-lg hover:shadow-black/30 ${!p.isAvailable ? "opacity-60 border-border/50" : "border-border"}`}>
      {/* Image area */}
      <div className="relative aspect-square bg-muted overflow-hidden">
        <ProductPhoto url={p.imageUrl} category={p.category} cafe alt={p.name} />

        {/* Availability badge */}
        <div className="absolute top-2 left-2">
          <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${p.isAvailable ? "bg-green-600 text-white" : "bg-muted text-muted-foreground"}`}>
            {p.isAvailable ? tr("Mavjud") : tr("Yo'q")}
          </span>
        </div>

        {/* Action buttons - appear on hover */}
        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button
            onClick={() => onEdit(p)}
            className="p-2 bg-primary rounded-lg text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onDelete(p.id)}
            className="p-2 bg-red-600/80 rounded-lg text-white hover:bg-red-700 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Info area */}
      <div className="p-3">
        <h4 className="font-semibold text-foreground text-sm leading-tight line-clamp-2 mb-1">{p.name}</h4>
        {p.description && (
          <p className="text-xs text-muted-foreground line-clamp-2 mb-2">{p.description}</p>
        )}
        <div className="flex items-end justify-between gap-1 mt-auto">
          <p className="text-base font-bold text-primary">{formatNumber(p.price)}<span className="text-xs text-muted-foreground font-normal ml-0.5">{tr("so'm")}{p.isScale ? ` / ${trv(p.unit)}` : ""}</span></p>
          {stock != null && (
            <div className="flex items-center gap-1 text-xs">
              <Layers className="h-3 w-3 text-muted-foreground" />
              <span className={stock <= 5 ? "text-red-400 font-medium" : "text-muted-foreground"}>{formatNumber(stock)} {trv(p.unit)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Product Row (List view) ───────────────────────────── */
function ProductRow({ product: p, catMeta, onEdit, onDelete }: {
  product: Product;
  catMeta: { label: string; color: string };
  onEdit: (p: Product) => void;
  onDelete: (id: number) => void;
}) {
  const stock = p.stock;

  return (
    <div className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${p.isAvailable ? "bg-card border-border hover:border-border" : "bg-card/50 border-border/50 opacity-60"}`}>
      {/* Thumbnail */}
      <div className="w-12 h-12 rounded-lg bg-muted overflow-hidden shrink-0 flex items-center justify-center">
        <ProductPhoto url={p.imageUrl} category={p.category} cafe alt={p.name} />
      </div>

      {/* Name + description */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-foreground text-sm truncate">{p.name}</p>
          {!p.isAvailable && <span className="text-xs text-muted-foreground shrink-0">{tr("· Yo'q")}</span>}
        </div>
        {p.description && <p className="text-xs text-muted-foreground truncate mt-0.5">{p.description}</p>}
      </div>

      {/* Stock */}
      {stock != null && (
        <div className="flex items-center gap-1 shrink-0">
          <Layers className="h-3 w-3 text-muted-foreground" />
          <span className={`text-xs ${stock <= 5 ? "text-red-400 font-medium" : "text-muted-foreground"}`}>{formatNumber(stock)} {trv(p.unit)}</span>
        </div>
      )}

      {/* Price */}
      <p className="text-sm font-bold text-foreground shrink-0 min-w-24 text-right">
        {formatNumber(p.price)}<span className="text-xs text-muted-foreground font-normal">{" "}{tr("so'm")}{p.isScale ? ` / ${trv(p.unit)}` : ""}</span>
      </p>

      {/* Actions */}
      <div className="flex gap-1 shrink-0">
        <Button variant="ghost" size="icon" onClick={() => onEdit(p)} className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent">
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => onDelete(p.id)} className="h-8 w-8 text-muted-foreground hover:text-red-400 hover:bg-red-400/10">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

/* ── Masalliq ───────────────────────────── */
function RawRow({ item: i, onEdit, onDelete }: { item: InvItem; onEdit: () => void; onDelete: () => void }) {
  const low = i.quantity <= i.minQuantity;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductPhoto url={i.imageUrl} category={i.category} cafe alt={i.name} /></div>
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-medium text-foreground">{i.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{[stockCategory(i.category), i.barcode].filter(Boolean).join(" · ")}</span>
      </button>
      <div className="shrink-0 text-right">
        <p className={`text-sm font-bold ${low ? "text-red-500" : "text-foreground"}`}>{formatNumber(i.quantity)} {trv(i.unit)}</p>
        {i.costPrice > 0 && <p className="text-xs text-muted-foreground">{formatMoney(i.costPrice)}</p>}
      </div>
      <Button variant="ghost" size="icon" aria-label={tr("Tahrirlash")} onClick={onEdit} className="h-8 w-8 text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></Button>
      <Button variant="ghost" size="icon" aria-label={tr("O'chirish")} onClick={onDelete} className="h-8 w-8 text-muted-foreground hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></Button>
    </div>
  );
}

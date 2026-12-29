import { LOW_STOCK_LIMIT, stockText } from "@/lib/stock";
import { useLive } from "@/lib/live";
import { findByScan } from "@/lib/scan-code";
import { useState, useRef, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaymentFields, usePayment, type PosCustomer } from "@/components/payment-fields";
import { PosCard, PosCategories, PosTabs, POS_GRID, POS_PAGE } from "@/components/pos-card";
import { ProductPhoto } from "@/components/product-photo";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  ShoppingCart, Trash2, Plus, Minus, Search,
  Barcode, Receipt,
  X, Percent, Printer, CheckCircle2, Tag,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney, roundTiyin } from "@/lib/money";
import { tr, trv } from "@/lib/i18n";


function fmt(n: number) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n) + ` ${tr("so'm")}`;
}



type Product = {
  id: number;
  name: string;
  price: number;
  category: string;
  barcode: string | null;
  imageUrl: string | null;
  stock: number | null;
  isScale: boolean;
  isAvailable: boolean;
  unit?: string;
  packUnit?: string | null;
  packSize?: number;
  packPrice?: number | null;
};

type CartItem = {
  product: Product;
  quantity: number;
  discountPct: number;
  sellByPack: boolean;
};

type Promo = { code: string; discountPercent: number; discountAmount: number; minOrder: number };

type ReceiptData = {
  items: { name: string; qty: number; price: number; discount: number; total: number }[];
  subtotal: number;
  discount: number;
  promoCode: string | null;
  total: number;
  paymentType: string;
  paidAmount: number;
  change: number;
  debt: number;
  customer: string;
  date: string;
  orderNum: string;
};

export default function RetailPos() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [view, setView] = useState<"menu" | "cart">("menu"); // tor ekranda bittasi ko'rinadi
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [showDiscount, setShowDiscount] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<Promo | null>(null);
  const [promoError, setPromoError] = useState("");
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [receiptWidth, setReceiptWidth] = useState(() => localStorage.getItem("receipt_width") || "80mm");
  const [venueInfo, setVenueInfo] = useState<{ name: string; logoUrl: string | null; address: string | null }>({ name: "", logoUrl: null, address: null });
  const barcodeRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const venueId = user?.venueId;

  const live = useLive();
  useEffect(() => {
    if (!venueId) return;
    apiFetch<Product[]>(`/api/venues/${venueId}/products`)
      .then(setProducts)
      .finally(() => setLoading(false));
    apiFetch<{ name: string; logoUrl: string | null; address: string | null }>(`/api/venues/${venueId}`)
      .then(v => setVenueInfo({ name: v.name, logoUrl: v.logoUrl, address: v.address }))
      .catch(() => {});
    apiFetch<PosCustomer[]>(`/api/venues/${venueId}/customers`)
      .then(setCustomers).catch(() => {});
  }, [venueId, live]);

  // Narx yoki qoldiq boshqa joyda o'zgarsa, savatdagi mahsulot ham yangilanadi
  useEffect(() => {
    setCart(prev => prev.map(c => ({ ...c, product: products.find(p => p.id === c.product.id) ?? c.product })));
  }, [products]);

  const addToCart = useCallback((product: Product) => {
    setCart(prev => {
      const existing = prev.find(c => c.product.id === product.id);
      if (existing) {
        if (product.isScale) return prev;
        if (product.stock !== null && existing.quantity >= product.stock) {
          toast({ title: tr("Omborda yetarli emas"), description: tr("{0}: {1} dona qoldi", product.name, product.stock), variant: "destructive" });
          return prev;
        }
        return prev.map(c =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      if (product.stock !== null && product.stock <= 0) {
        toast({ title: tr("Omborda yo'q"), description: product.name, variant: "destructive" });
        return prev;
      }
      return [...prev, { product, quantity: product.isScale ? 0 : 1, discountPct: 0, sellByPack: false }];
    });
  }, [toast]);

  const handleBarcodeScan = useCallback((code: string) => {
    if (!code.trim()) return;
    const found = findByScan(products, code);
    if (found) {
      addToCart(found);
      toast({ title: tr("{0} qo'shildi", found.name) });
    } else {
      toast({ title: tr("Mahsulot topilmadi"), description: tr("Barcode: {0}", code), variant: "destructive" });
    }
    setBarcodeInput("");
    barcodeRef.current?.focus();
  }, [products, addToCart, toast]);

  const handleBarcodeKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleBarcodeScan(barcodeInput);
  };

  const updateQuantity = (productId: number, delta: number) => {
    setCart(prev =>
      prev.map(c => {
        if (c.product.id !== productId) return c;
        const newQty = c.quantity + delta;
        if (newQty <= 0) return c;
        if (c.product.stock !== null && getItemUnits({ ...c, quantity: newQty }) > c.product.stock) {
          toast({ title: tr("Omborda yetarli emas"), variant: "destructive" });
          return c;
        }
        return { ...c, quantity: newQty };
      })
    );
  };

  const setItemDiscount = (productId: number, pct: number) => {
    setCart(prev =>
      prev.map(c =>
        c.product.id === productId ? { ...c, discountPct: Math.min(100, Math.max(0, pct)) } : c
      )
    );
  };

  const setScaleQty = (productId: number, qty: number) => {
    setCart(prev => prev.map(c => c.product.id === productId ? { ...c, quantity: qty } : c));
  };

  const toggleSellByPack = (productId: number) => {
    setCart(prev => prev.map(c => c.product.id === productId ? { ...c, sellByPack: !c.sellByPack, quantity: 1 } : c));
  };

  const removeFromCart = (productId: number) => {
    setCart(prev => prev.filter(c => c.product.id !== productId));
  };

  const getItemUnits = (c: CartItem) => c.sellByPack && c.product.packSize && c.product.packSize > 1 ? c.quantity * c.product.packSize : c.quantity;
  const getItemTotal = (c: CartItem) => {
    if (c.sellByPack && c.product.packPrice && c.product.packPrice > 0) return roundTiyin(c.quantity * c.product.packPrice);
    return roundTiyin(c.product.price * getItemUnits(c));
  };
  const subtotal = cart.reduce((sum, c) => sum + getItemTotal(c), 0);
  const getDiscountPct = (c: CartItem) => 100 - (100 - c.discountPct) * (100 - globalDiscount) / 100;
  const getLineTotal = (c: CartItem) => roundTiyin(getItemTotal(c) * (1 - getDiscountPct(c) / 100));
  const beforePromo = roundTiyin(cart.reduce((sum, c) => sum + getLineTotal(c), 0));
  // Serverdagi app/promo.py bilan bir xil hisob; yakuniy qarorni server qiladi
  const promoApplies = !!promo && cart.length > 0 && beforePromo >= promo.minOrder;
  const promoOff = promoApplies ? Math.min(beforePromo, roundTiyin(roundTiyin(beforePromo * promo.discountPercent / 100) + promo.discountAmount)) : 0;
  const total = roundTiyin(beforePromo - promoOff);
  const discountTotal = roundTiyin(subtotal - total);
  const pay = usePayment(total);
  const { cash, card, transfer, change, debt: debtAmount, type: paymentType } = pay;
  const checkoutBlocker =
    cart.length === 0 ? tr("Savat bo'sh")
    : cart.some(c => c.quantity <= 0) ? tr("Miqdorni kiriting")
    : pay.problem;

  const applyPromo = async () => {
    const code = promoInput.trim();
    if (!code || !venueId) return;
    setPromoError("");
    try {
      setPromo(await apiFetch<Promo>(`/api/venues/${venueId}/promo-codes/check?code=${encodeURIComponent(code)}`));
      setPromoInput("");
    } catch (err: any) {
      setPromo(null);
      setPromoError(err.message);
    }
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || !venueId) return;
    setSubmitting(true);
    try {
      const orderData = await apiFetch<{ id: number }>(`/api/venues/${venueId}/retail/sales`, {
        method: "POST",
        body: JSON.stringify({
          paymentType,
          discountAmount: discountTotal,
          promoCode: promoApplies ? promo.code : null,
          cashAmount: cash,
          cardAmount: card,
          transferAmount: transfer,
          debtAmount,
          customerId: debtAmount > 0 ? pay.form.customerId : null,
          debtCustomerName: debtAmount > 0 ? pay.form.name.trim() : null,
          debtCustomerPhone: debtAmount > 0 ? pay.form.phone : null,
          items: cart.map(c => ({
            productId: c.product.id,
            productName: c.product.name,
            quantity: getItemUnits(c),
            unitPrice: getItemTotal(c) / getItemUnits(c),
            discountPct: getDiscountPct(c),
          })),
        }),
      });
      const now = new Date();
      const receiptData: ReceiptData = {
        items: cart.map(c => ({
          name: c.product.name + (c.sellByPack && c.product.packUnit ? ` (${c.quantity} ${trv(c.product.packUnit)})` : ""),
          qty: getItemUnits(c),
          price: getItemTotal(c) / getItemUnits(c),
          discount: Number(getDiscountPct(c).toFixed(2)),
          total: getLineTotal(c),
        })),
        subtotal,
        discount: discountTotal,
        promoCode: promoApplies ? promo.code : null,
        total,
        paymentType: pay.paid === 0 && debtAmount > 0 ? tr("Qarzga") : paymentType === "cash" ? tr("Naqd") : paymentType === "card" ? tr("Karta") : paymentType === "transfer" ? tr("O'tkazma") : tr("Aralash"),
        paidAmount: pay.paid,
        change,
        debt: debtAmount,
        customer: debtAmount > 0 ? pay.form.name.trim() : "",
        date: now.toLocaleString("uz-UZ"),
        orderNum: (() => { const L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"; const id = orderData?.id || now.getTime(); return L[id % 26] + L[Math.floor(id / 26) % 26] + String(id % 100000).padStart(5, "0"); })(),
      };
      setReceipt(receiptData);
      toast({ title: tr("Sotuv muvaffaqiyatli!") });

      // Reload products to get updated stock
      apiFetch<Product[]>(`/api/venues/${venueId}/products`).then(setProducts);
      setCart([]);
      pay.reset();
      setView("menu");
      // Mijozlar ro'yxatini yangilash
      if (venueId) apiFetch<PosCustomer[]>(`/api/venues/${venueId}/customers`).then(setCustomers).catch(() => {});
      setGlobalDiscount(0);
      setPromo(null);
      setPromoInput("");
      setPromoError("");
    } catch (err: any) {
      toast({ title: tr("Xato"), description: err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrint = () => {
    if (!receiptRef.current) return;
    const printWin = window.open("", "_blank", "width=320,height=600");
    if (!printWin) return;
    const w = receiptWidth;
    const fs = w === "58mm" ? "9px" : w === "57mm" ? "9px" : "11px";
    printWin.document.write(`<html><head><title>${tr("Chek")}</title>
<style>
@page { size: ${w} auto; margin: 0; }
@media print {
  html, body { width: ${w}; margin: 0; padding: 0; }
}
body { font-family: 'Courier New', monospace; font-size: ${fs}; padding: 2mm; margin: 0; width: ${w}; box-sizing: border-box; color: #000; }
* { box-sizing: border-box; }
.center { text-align: center; }
.bold { font-weight: bold; }
.line, .border-t, .border-dashed { border: none; border-top: 1px dashed #000; margin: 3px 0; }
table { width: 100%; border-collapse: collapse; }
td { padding: 1px 0; vertical-align: top; font-size: 11px; }
.right, .text-right { text-align: right; }
img { max-width: 30mm; max-height: 15mm; display: block; margin: 0 auto 2mm; }
.text-center { text-align: center; }
.font-bold { font-weight: bold; }
.text-sm { font-size: 12px; }
.text-xs { font-size: 10px; }
.text-\\[10px\\] { font-size: 9px; }
.flex { display: flex; }
.justify-between { justify-content: space-between; }
.text-gray-500, .text-gray-600, .text-muted-foreground { color: #666; }
.mb-1, .mb-3 { margin-bottom: 2mm; }
.my-2 { margin: 1.5mm 0; }
.mx-auto { margin-left: auto; margin-right: auto; }
.space-y-1 > * + * { margin-top: 1mm; }
.space-y-2 > * + * { margin-top: 1.5mm; }
.pt-1 { padding-top: 1mm; }
p { margin: 0; }
.align-top { vertical-align: top; }
</style></head>
<body>${receiptRef.current.innerHTML}
<script>window.onload=function(){window.print();window.close();}</script></body></html>`);
    printWin.document.close();
  };

  const filteredProducts = products.filter(p =>
    p.isAvailable && (
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode && p.barcode.includes(search)) ||
      p.category.toLowerCase().includes(search.toLowerCase())
    )
  );

  const categories = [...new Set(products.filter(p => p.isAvailable).map(p => p.category))];
  const [selectedCat, setSelectedCat] = useState<string | null>(null);

  const displayProducts = selectedCat
    ? filteredProducts.filter(p => p.category === selectedCat)
    : filteredProducts;

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <div className={POS_PAGE}>
      <PosTabs className="mx-3 mt-3 flex lg:hidden" value={view} onChange={setView} tabs={[{ key: "menu", label: tr("Mahsulotlar") }, { key: "cart", label: tr("Savat"), badge: cart.length }]} />
      <div className="flex min-h-0 flex-1 gap-4 p-3 lg:p-4">
        {/* Left — Products */}
        <div className={`min-w-0 flex-1 flex-col gap-3 ${view === "menu" ? "flex" : "hidden lg:flex"}`}>
          {/* Barcode + search */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                ref={barcodeRef}
                placeholder={tr("Barcode skanerlang...")}
                value={barcodeInput}
                onChange={e => setBarcodeInput(e.target.value)}
                onKeyDown={handleBarcodeKeyDown}
                className="pl-10"
                autoFocus
              />
            </div>
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={tr("Nomi bo'yicha qidirish...")}
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          {/* Categories */}
          <PosCategories items={categories} value={selectedCat} all={tr("Barchasi")} onChange={setSelectedCat} />

          {/* Products grid */}
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            {displayProducts.length === 0 ? (
              <div className="text-center text-muted-foreground py-12">{tr("Mahsulot topilmadi")}</div>
            ) : (
              <div className={POS_GRID}>
                {displayProducts.map(p => {
                  const line = cart.find(c => c.product.id === p.id);
                  return (
                    <PosCard key={p.id} product={p} count={line && (line.quantity || "⚖")} disabled={p.stock !== null && p.stock <= 0} onClick={() => addToCart(p)}>
                      {p.stock !== null && <span className={`block truncate text-xs ${p.stock <= LOW_STOCK_LIMIT ? "font-medium text-red-500" : "text-muted-foreground"}`}>{tr("Qoldiq: {0}", stockText(p))}{p.isScale && " ⚖"}</span>}
                    </PosCard>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right — Cart */}
        <Card className={`w-full min-w-0 shrink-0 flex-col lg:w-[400px] ${view === "cart" ? "flex" : "hidden lg:flex"}`}>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5" />
                {tr("Savat ({0})", cart.length)}
              </CardTitle>
              {cart.length > 0 && (
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowDiscount(!showDiscount)}>
                    <Percent className="h-3 w-3 mr-1" />{" "}{tr("Chegirma")}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs text-red-500" onClick={() => { setCart([]); setPromo(null); }}>
                    <Trash2 className="h-3 w-3 mr-1" />{" "}{tr("Tozalash")}
                  </Button>
                </div>
              )}
            </div>
            {showDiscount && (
              <div className="flex items-center gap-2 mt-2 p-2 rounded-lg bg-muted/50">
                <span className="text-xs text-muted-foreground whitespace-nowrap">{tr("Umumiy chegirma:")}</span>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={globalDiscount || ""}
                  onChange={e => setGlobalDiscount(Math.min(100, Math.max(0, Number(e.target.value))))}
                  className="h-7 w-20 text-xs"
                  placeholder="0"
                />
                <span className="text-xs text-muted-foreground">%</span>
              </div>
            )}
          </CardHeader>
          <CardContent className="flex-1 flex flex-col gap-3 overflow-hidden p-3">
            <div className="min-h-24 flex-1 overflow-y-auto space-y-1.5">
              {cart.length === 0 && (
                <div className="text-center text-muted-foreground py-8">
                  <ShoppingCart className="h-10 w-10 mx-auto mb-2 opacity-30" />
                  {tr("Mahsulot qo'shing")}
                </div>
              )}
              {cart.map(c => (
                <div key={c.product.id} className="p-2 rounded-lg bg-muted/50 space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg"><ProductPhoto url={c.product.imageUrl} category={c.product.category} /></div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate" title={c.product.name}>{c.product.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.sellByPack && c.product.packPrice && c.product.packPrice > 0 ? fmt(c.product.packPrice) : fmt(c.product.price)} × {c.sellByPack && c.product.packSize && c.product.packSize > 1 ? `${c.quantity} ${trv(c.product.packUnit)} (${getItemUnits(c)} ${trv(c.product.unit)})` : `${Number.isInteger(c.quantity) ? c.quantity : c.quantity.toFixed(7).replace(/0+$/, "").replace(/\.$/, "")} ${trv(c.product.unit || "dona")}`}
                      </div>
                      <div className="text-sm font-bold">{fmt(getLineTotal(c))}</div>
                      {c.product.packUnit && c.product.packSize && c.product.packSize > 1 && !c.product.isScale && (
                        <div className="flex gap-1 mt-0.5">
                          <button type="button" onClick={() => !c.sellByPack || toggleSellByPack(c.product.id)}
                            className={`text-[10px] px-1.5 py-0.5 rounded ${!c.sellByPack ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                            {trv(c.product.unit || "dona")}
                          </button>
                          <button type="button" onClick={() => c.sellByPack || toggleSellByPack(c.product.id)}
                            className={`text-[10px] px-1.5 py-0.5 rounded ${c.sellByPack ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                            {trv(c.product.packUnit)}
                          </button>
                        </div>
                      )}
                    </div>
                    {c.product.isScale ? (
                      <div className="flex items-center gap-1">
                        <Input type="number" step="0.0000001" min="0" value={c.quantity || ""} onChange={e => setScaleQty(c.product.id, parseFloat(e.target.value) || 0)}
                          placeholder="0.0000000" className="h-8 w-24 px-1 text-center text-sm font-bold border-input bg-input" />
                        <span className="text-xs text-muted-foreground">{trv(c.product.unit || "kg")}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button size="icon" variant="outline" className="h-7 w-7" aria-label={tr("{0}: kamaytirish", c.product.name)} onClick={() => updateQuantity(c.product.id, -1)}>
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-7 text-center text-sm font-bold">{c.quantity}</span>
                        <Button size="icon" variant="outline" className="h-7 w-7" aria-label={tr("{0}: ko'paytirish", c.product.name)} onClick={() => updateQuantity(c.product.id, 1)}>
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    )}
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500 shrink-0" aria-label={tr("O'chirish")} onClick={() => removeFromCart(c.product.id)}>
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                  {c.discountPct > 0 && (
                    <div className="text-xs text-emerald-500 pl-1">{tr("-{0}% chegirma", c.discountPct)}</div>
                  )}
                  {showDiscount && (
                    <div className="flex items-center gap-1 pl-1">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={c.discountPct || ""}
                        onChange={e => setItemDiscount(c.product.id, Number(e.target.value))}
                        className="h-6 w-16 text-xs"
                        placeholder="0%"
                      />
                      <span className="text-xs text-muted-foreground">%</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Payment methods */}
            {cart.length > 0 && <PaymentFields pay={pay} customers={customers} />}

            {/* Total and checkout */}
            <div className="border-t pt-3 space-y-2">
              {cart.length > 0 && (promo ? (
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5"><Tag className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate font-mono font-medium">{promo.code}</span>
                    {!promoApplies && <span className="text-xs text-amber-500">{tr("{0}dan ishlaydi", formatMoney(promo.minOrder))}</span>}
                  </span>
                  <span className="flex items-center gap-1">
                    {promoApplies && <span className="text-emerald-500">-{fmt(promoOff)}</span>}
                    <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={tr("Promo-kodni olib tashlash")} onClick={() => setPromo(null)}><X className="h-3 w-3" /></Button>
                  </span>
                </div>
              ) : (
                <div>
                  <div className="flex gap-1.5">
                    <Input value={promoInput} onChange={e => { setPromoInput(e.target.value.toUpperCase()); setPromoError(""); }}
                      onKeyDown={e => { if (e.key === "Enter") applyPromo(); }} maxLength={30} placeholder={tr("Promo-kod")} aria-label={tr("Promo-kod")} className="h-8 flex-1 font-mono text-sm" />
                    <Button size="sm" variant="outline" className="h-8" disabled={!promoInput.trim()} onClick={applyPromo}>{tr("Qo'llash")}</Button>
                  </div>
                  {promoError && <p className="mt-1 text-xs text-red-500">{promoError}</p>}
                </div>
              ))}
              {discountTotal > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{tr("Chegirma:")}</span>
                  <span className="text-emerald-500">-{fmt(discountTotal)}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-lg font-bold">{tr("Jami:")}</span>
                <span className="text-2xl font-bold">{fmt(total)}</span>
              </div>
              <Button
                variant="success"
                className="w-full h-12 text-lg"
                disabled={submitting || checkoutBlocker !== null}
                onClick={handleCheckout}
              >
                <Receipt className="h-5 w-5 mr-2" />
                {submitting ? tr("Yuklanmoqda...") : checkoutBlocker ? checkoutBlocker : debtAmount > 0 ? tr("Sotish ({0} qarz)", fmt(debtAmount)) : tr("Sotish")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Receipt modal */}
      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setReceipt(null)} />
          <div className="relative bg-card border border-border rounded-xl shadow-2xl max-w-sm w-full mx-4 max-h-[90vh] overflow-y-auto">
            <div className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-500" />{" "}{tr("Sotuv cheki")}
                </h3>
                <div className="flex items-center gap-1">
                  <select
                    value={receiptWidth}
                    onChange={e => { setReceiptWidth(e.target.value); localStorage.setItem("receipt_width", e.target.value); }}
                    className="h-8 rounded border border-input bg-input px-2 text-xs"
                  >
                    <option value="57mm">{tr("57mm")}</option>
                    <option value="58mm">{tr("58mm")}</option>
                    <option value="76mm">{tr("76mm")}</option>
                    <option value="80mm">{tr("80mm")}</option>
                  </select>
                  <Button size="sm" variant="outline" onClick={handlePrint}>
                    <Printer className="h-4 w-4 mr-1" />{" "}{tr("Chop etish")}
                  </Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setReceipt(null); barcodeRef.current?.focus(); }}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Printable receipt */}
              <div ref={receiptRef} className="bg-white text-black p-4 rounded-lg text-xs font-mono space-y-2">
                {venueInfo.logoUrl && <img src={venueInfo.logoUrl} alt="logo" className="mx-auto max-w-[120px] max-h-[60px] mb-1" />}
                <div className="text-center font-bold text-sm">{venueInfo.name || tr("Do'kon")}</div>
                {venueInfo.address && <div className="text-center text-[10px] text-gray-500">{venueInfo.address}</div>}
                <div className="text-center text-[10px]">{receipt.date}</div>
                <div className="text-center text-[10px]">{tr("Chek {0}", receipt.orderNum)}</div>
                <div className="text-center text-[10px]">{tr("Kassir: {0}", user?.name || "—")}</div>
                <div className="border-t border-dashed border-gray-400 my-2" />
                <table className="w-full">
                  <thead>
                    <tr className="text-[10px] text-gray-600">
                      <td>{tr("Mahsulot")}</td>
                      <td className="text-right">{tr("Summa")}</td>
                    </tr>
                  </thead>
                  <tbody>
                    {receipt.items.map((item, i) => (
                      <tr key={i}>
                        <td>
                          <div>{item.name}</div>
                          <div className="text-[10px] text-gray-500">
                            {fmt(item.price)} × {Number.isInteger(item.qty) ? item.qty : item.qty.toFixed(7).replace(/0+$/, "").replace(/\.$/, "")}
                            {item.discount > 0 && ` (-${item.discount}%)`}
                          </div>
                        </td>
                        <td className="text-right font-bold align-top">{fmt(item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="border-t border-dashed border-gray-400 my-2" />
                {receipt.discount > 0 && (
                  <div className="flex justify-between">
                    <span>{tr("Chegirma:")}</span>
                    <span>-{fmt(receipt.discount)}</span>
                  </div>
                )}
                {receipt.promoCode && (
                  <div className="flex justify-between">
                    <span>{tr("Promo-kod:")}</span>
                    <span>{receipt.promoCode}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm">
                  <span>{tr("JAMI:")}</span>
                  <span>{fmt(receipt.total)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{tr("To'lov:")}</span>
                  <span>{receipt.paymentType}</span>
                </div>
                {receipt.paidAmount > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>{tr("Berildi:")}</span>
                      <span>{fmt(receipt.paidAmount)}</span>
                    </div>
                    {receipt.change > 0 && (
                      <div className="flex justify-between">
                        <span>{tr("Qaytim:")}</span>
                        <span>{fmt(receipt.change)}</span>
                      </div>
                    )}
                  </>
                )}
                {receipt.debt > 0 && (
                  <>
                    <div className="flex justify-between font-bold"><span>{tr("Qarz:")}</span><span>{fmt(receipt.debt)}</span></div>
                    <div className="flex justify-between"><span>{tr("Mijoz:")}</span><span>{receipt.customer}</span></div>
                  </>
                )}
                <div className="border-t border-dashed border-gray-400 my-2" />
                <div className="text-center text-[10px] text-gray-500">{tr("Xaridingiz uchun rahmat!")}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { LOW_STOCK_LIMIT, stockText } from "@/lib/stock";
import { useLive } from "@/lib/live";
import { findByScan } from "@/lib/scan-code";
import { useState, useRef, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput, localPhone, phoneValid } from "@/components/phone-input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  ShoppingCart, Trash2, Plus, Minus, Search,
  Barcode, CreditCard, Banknote, ArrowRightLeft, Receipt,
  X, Percent, Printer, CheckCircle2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

const roundTiyin = (n: number) => Math.round(Number((n * 100).toFixed(4))) / 100;

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 2 }).format(n) + " so'm";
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

type ReceiptData = {
  items: { name: string; qty: number; price: number; discount: number; total: number }[];
  subtotal: number;
  discount: number;
  total: number;
  paymentType: string;
  paidAmount: number;
  change: number;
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
  const [payMethod, setPayMethod] = useState<"cash" | "card" | "transfer" | null>(null);
  const [cashAmount, setCashAmount] = useState("");
  const [cardAmount, setCardAmount] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [debtEnabled, setDebtEnabled] = useState(false);
  const [debtCustomerName, setDebtCustomerName] = useState("");
  const [debtCustomerPhone, setDebtCustomerPhone] = useState("");
  const [debtCustomerId, setDebtCustomerId] = useState<number | null>(null);
  const [customers, setCustomers] = useState<{ id: number; name: string; phone: string; totalDebt: number }[]>([]);
  const [showCustomerList, setShowCustomerList] = useState(false);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [showDiscount, setShowDiscount] = useState(false);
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
    apiFetch<{ id: number; name: string; phone: string; totalDebt: number }[]>(`/api/venues/${venueId}/customers`)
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
          toast({ title: "Omborda yetarli emas", description: `${product.name}: ${product.stock} dona qoldi`, variant: "destructive" });
          return prev;
        }
        return prev.map(c =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      if (product.stock !== null && product.stock <= 0) {
        toast({ title: "Omborda yo'q", description: product.name, variant: "destructive" });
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
      toast({ title: `${found.name} qo'shildi` });
    } else {
      toast({ title: "Mahsulot topilmadi", description: `Barcode: ${code}`, variant: "destructive" });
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
          toast({ title: "Omborda yetarli emas", variant: "destructive" });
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
  const total = roundTiyin(cart.reduce((sum, c) => sum + getLineTotal(c), 0));
  const discountTotal = roundTiyin(subtotal - total);
  const cash = debtEnabled ? Number(cashAmount) || 0 : payMethod === "cash" ? total : 0;
  const card = debtEnabled ? Number(cardAmount) || 0 : payMethod === "card" ? total : 0;
  const transfer = debtEnabled ? Number(transferAmount) || 0 : payMethod === "transfer" ? total : 0;
  const totalPaid = cash + card + transfer;
  const debtAmount = debtEnabled ? Math.max(0, roundTiyin(total - totalPaid)) : 0;
  const change = cash > 0 ? Math.max(0, roundTiyin(totalPaid - total)) : 0;
  const paymentType = cash > 0 && card === 0 && transfer === 0 ? "cash" : card > 0 && cash === 0 && transfer === 0 ? "card" : transfer > 0 && cash === 0 && card === 0 ? "transfer" : "mixed";

  const checkoutBlocker =
    cart.length === 0 ? "Savat bo'sh"
    : cart.some(c => c.quantity <= 0) ? "Miqdorni kiriting"
    : !debtEnabled && !payMethod ? "To'lov usulini tanlang"
    : debtEnabled && debtAmount > 0 && !debtCustomerName.trim() ? "Mijoz ismini kiriting"
    : debtEnabled && debtAmount > 0 && !phoneValid(debtCustomerPhone) ? "Mijoz telefonini to'liq yozing"
    : null;

  const handleCheckout = async () => {
    if (cart.length === 0 || !venueId) return;
    setSubmitting(true);
    try {
      const orderData = await apiFetch<{ id: number }>(`/api/venues/${venueId}/retail/sales`, {
        method: "POST",
        body: JSON.stringify({
          paymentType,
          discountAmount: discountTotal,
          cashAmount: cash,
          cardAmount: card,
          transferAmount: transfer,
          debtAmount,
          customerId: debtEnabled && debtCustomerId ? debtCustomerId : null,
          debtCustomerName: debtEnabled && debtAmount > 0 ? debtCustomerName : null,
          debtCustomerPhone: debtEnabled && debtAmount > 0 ? debtCustomerPhone : null,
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
          name: c.product.name + (c.sellByPack && c.product.packUnit ? ` (${c.quantity} ${c.product.packUnit})` : ""),
          qty: getItemUnits(c),
          price: getItemTotal(c) / getItemUnits(c),
          discount: Number(getDiscountPct(c).toFixed(2)),
          total: getLineTotal(c),
        })),
        subtotal,
        discount: discountTotal,
        total,
        paymentType: paymentType === "cash" ? "Naqd" : paymentType === "card" ? "Karta" : paymentType === "transfer" ? "O'tkazma" : "Aralash",
        paidAmount: totalPaid,
        change,
        date: now.toLocaleString("uz-UZ"),
        orderNum: (() => { const L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"; const id = orderData?.id || now.getTime(); return L[id % 26] + L[Math.floor(id / 26) % 26] + String(id % 100000).padStart(5, "0"); })(),
      };
      setReceipt(receiptData);
      toast({ title: "Sotuv muvaffaqiyatli!" });

      // Reload products to get updated stock
      apiFetch<Product[]>(`/api/venues/${venueId}/products`).then(setProducts);
      setCart([]);
      setPayMethod(null);
      setCashAmount("");
      setCardAmount("");
      setTransferAmount("");
      setDebtEnabled(false);
      setDebtCustomerName("");
      setDebtCustomerPhone("");
      setDebtCustomerId(null);
      setShowCustomerList(false);
      // Mijozlar ro'yxatini yangilash
      if (venueId) apiFetch<{ id: number; name: string; phone: string; totalDebt: number }[]>(`/api/venues/${venueId}/customers`).then(setCustomers).catch(() => {});
      setGlobalDiscount(0);
    } catch (err: any) {
      toast({ title: "Xato", description: err.message, variant: "destructive" });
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
    printWin.document.write(`<html><head><title>Chek</title>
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

  const categories = [...new Set(products.map(p => p.category))];
  const [selectedCat, setSelectedCat] = useState<string | null>(null);

  const displayProducts = selectedCat
    ? filteredProducts.filter(p => p.category === selectedCat)
    : filteredProducts;

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  return (
    <>
      <div className="flex flex-col lg:flex-row h-[calc(100vh-4rem)] gap-4 p-4">
        {/* Left — Products */}
        <div className="flex-1 flex flex-col gap-3 overflow-hidden">
          {/* Barcode + search */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                ref={barcodeRef}
                placeholder="Barcode skanerlang..."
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
                placeholder="Nomi bo'yicha qidirish..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          {/* Categories */}
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
            <Button size="sm" variant={selectedCat === null ? "default" : "outline"} onClick={() => setSelectedCat(null)}>
              Barchasi
            </Button>
            {categories.map(cat => (
              <Button key={cat} size="sm" variant={selectedCat === cat ? "default" : "outline"} onClick={() => setSelectedCat(cat)} className="whitespace-nowrap">
                {cat}
              </Button>
            ))}
          </div>

          {/* Products grid */}
          <div className="flex-1 overflow-y-auto">
            {displayProducts.length === 0 ? (
              <div className="text-center text-muted-foreground py-12">Mahsulot topilmadi</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {displayProducts.map(p => (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    className="p-3 rounded-lg border bg-card hover:bg-accent transition-colors text-left relative"
                  >
                    {p.imageUrl && (
                      <img src={p.imageUrl} alt={p.name} className="w-full h-16 object-cover rounded mb-1" />
                    )}
                    <div className="font-medium text-sm truncate">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.category}{p.isScale && <span className="ml-1 text-primary">⚖</span>}</div>
                    <div className="font-bold text-sm mt-1">{fmt(p.price)}</div>
                    {p.stock !== null && (
                      <div className={`text-xs mt-0.5 ${p.stock <= LOW_STOCK_LIMIT ? "text-red-500" : "text-muted-foreground"}`}>
                        Qoldiq: {stockText(p)}
                      </div>
                    )}
                    {p.barcode && <div className="text-xs text-muted-foreground truncate">{p.barcode}</div>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right — Cart */}
        <Card className="lg:w-[400px] flex flex-col shrink-0">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5" />
                Savat ({cart.length})
              </CardTitle>
              {cart.length > 0 && (
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowDiscount(!showDiscount)}>
                    <Percent className="h-3 w-3 mr-1" /> Chegirma
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs text-red-500" onClick={() => setCart([])}>
                    <Trash2 className="h-3 w-3 mr-1" /> Tozalash
                  </Button>
                </div>
              )}
            </div>
            {showDiscount && (
              <div className="flex items-center gap-2 mt-2 p-2 rounded-lg bg-muted/50">
                <span className="text-xs text-muted-foreground whitespace-nowrap">Umumiy chegirma:</span>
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
            <div className="flex-1 overflow-y-auto space-y-1.5">
              {cart.length === 0 && (
                <div className="text-center text-muted-foreground py-8">
                  <ShoppingCart className="h-10 w-10 mx-auto mb-2 opacity-30" />
                  Mahsulot qo'shing
                </div>
              )}
              {cart.map(c => (
                <div key={c.product.id} className="p-2 rounded-lg bg-muted/50 space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{c.product.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.sellByPack && c.product.packPrice && c.product.packPrice > 0 ? fmt(c.product.packPrice) : fmt(c.product.price)} × {c.sellByPack && c.product.packSize && c.product.packSize > 1 ? `${c.quantity} ${c.product.packUnit} (${getItemUnits(c)} ${c.product.unit})` : `${Number.isInteger(c.quantity) ? c.quantity : c.quantity.toFixed(7).replace(/0+$/, "").replace(/\.$/, "")} ${c.product.unit || "dona"}`}
                      </div>
                      {c.product.packUnit && c.product.packSize && c.product.packSize > 1 && !c.product.isScale && (
                        <div className="flex gap-1 mt-0.5">
                          <button type="button" onClick={() => !c.sellByPack || toggleSellByPack(c.product.id)}
                            className={`text-[10px] px-1.5 py-0.5 rounded ${!c.sellByPack ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                            {c.product.unit || "dona"}
                          </button>
                          <button type="button" onClick={() => c.sellByPack || toggleSellByPack(c.product.id)}
                            className={`text-[10px] px-1.5 py-0.5 rounded ${c.sellByPack ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                            {c.product.packUnit}
                          </button>
                        </div>
                      )}
                    </div>
                    {c.product.isScale ? (
                      <div className="flex items-center gap-1">
                        <Input type="number" step="0.0000001" min="0" value={c.quantity || ""} onChange={e => setScaleQty(c.product.id, parseFloat(e.target.value) || 0)}
                          placeholder="0.0000000" className="h-8 w-28 text-center text-sm font-bold border-input bg-input" />
                        <span className="text-xs text-muted-foreground">{c.product.unit || "kg"}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => updateQuantity(c.product.id, -1)}>
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-7 text-center text-sm font-bold">{c.quantity}</span>
                        <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => updateQuantity(c.product.id, 1)}>
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    )}
                    <div className="text-sm font-bold w-24 text-right">
                      {fmt(getItemTotal(c) * (1 - c.discountPct / 100))}
                    </div>
                    <Button size="icon" variant="ghost" className="h-6 w-6 text-red-500 shrink-0" onClick={() => removeFromCart(c.product.id)}>
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                  {c.discountPct > 0 && (
                    <div className="text-xs text-emerald-500 pl-1">-{c.discountPct}% chegirma</div>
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
            {cart.length > 0 && (
              <div className="space-y-2.5">
                {/* Qarz toggle */}
                <div className="flex items-center justify-between">
                  <div className="text-xs font-medium text-muted-foreground">To'lov usuli</div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Qarzga</span>
                    <button type="button" onClick={() => { setDebtEnabled(!debtEnabled); if (!debtEnabled) { setCashAmount(""); setCardAmount(""); setTransferAmount(""); } }}
                      className={`relative w-9 h-5 rounded-full transition-colors ${debtEnabled ? "bg-red-500" : "bg-muted-foreground/40"}`}>
                      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${debtEnabled ? "translate-x-4" : ""}`} />
                    </button>
                  </div>
                </div>

                {!debtEnabled ? (
                  /* Oddiy to'lov — tanlangan usulga doim joriy jami summa yoziladi */
                  <div className="flex gap-1.5">
                    {([["cash", "Naqd", Banknote, "text-green-600"],
                       ["card", "Karta", CreditCard, "text-blue-600"],
                       ["transfer", "O'tkazma", ArrowRightLeft, "text-purple-600"]] as const).map(([key, label, Icon, color]) => (
                      <Button key={key} size="sm" variant={payMethod === key ? "default" : "outline"}
                        onClick={() => setPayMethod(key)}
                        className="flex-1 text-xs">
                        <Icon className={`h-3.5 w-3.5 mr-1 ${payMethod === key ? "" : color}`} /> {label}
                      </Button>
                    ))}
                  </div>
                ) : (
                  /* Qarzga — qo'lda summa kiritish */
                  <div className="space-y-1.5">
                    <div className="space-y-1.5 p-2 rounded-lg border border-red-200 bg-red-50">
                      <div className="relative">
                        <Input value={debtCustomerName} onChange={e => {
                          setDebtCustomerName(e.target.value);
                          setDebtCustomerId(null);
                          setShowCustomerList(e.target.value.length > 0);
                        }}
                          onFocus={() => { if (debtCustomerName.length > 0) setShowCustomerList(true); }}
                          placeholder="Mijoz ismi *" className="h-8 text-sm bg-input" />
                        {showCustomerList && (() => {
                          const q = debtCustomerName.toLowerCase();
                          const filtered = customers.filter(c => c.name.toLowerCase().includes(q) || (c.phone && c.phone.includes(q)));
                          return filtered.length > 0 ? (
                            <div className="absolute z-50 top-full left-0 right-0 mt-0.5 bg-popover border border-border rounded-md shadow-lg max-h-32 overflow-y-auto">
                              {filtered.map(c => (
                                <button key={c.id} type="button" className="w-full text-left px-2.5 py-1.5 hover:bg-accent flex items-center justify-between text-xs"
                                  onClick={() => { setDebtCustomerId(c.id); setDebtCustomerName(c.name); setDebtCustomerPhone(c.phone || ""); setShowCustomerList(false); }}>
                                  <div>
                                    <div className="font-medium">{c.name}</div>
                                    {c.phone && <div className="text-muted-foreground">+998{localPhone(c.phone)}</div>}
                                  </div>
                                  {c.totalDebt > 0 && <span className="text-red-500 font-medium">{fmt(c.totalDebt)}</span>}
                                </button>
                              ))}
                            </div>
                          ) : null;
                        })()}
                      </div>
                      <PhoneInput value={debtCustomerPhone} onChange={setDebtCustomerPhone} className="h-8 text-sm" prefixClassName="px-2.5 text-xs" />
                      {debtCustomerId && <div className="text-[10px] text-emerald-600">✓ Mavjud mijoz tanlandi</div>}
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-medium text-muted-foreground">Qisman to'lov (ixtiyoriy)</div>
                      <button type="button" onClick={() => { setCashAmount(""); setCardAmount(""); setTransferAmount(""); }}
                        className="text-[10px] text-red-500 hover:underline">Hammasi qarzga</button>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 w-20 shrink-0">
                          <Banknote className="h-3 w-3 text-green-600" /><span className="text-xs">Naqd</span>
                        </div>
                        <Input type="number" value={cashAmount} onChange={e => setCashAmount(e.target.value)} placeholder="0" className="h-7 text-sm flex-1" />
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 w-20 shrink-0">
                          <CreditCard className="h-3 w-3 text-blue-600" /><span className="text-xs">Karta</span>
                        </div>
                        <Input type="number" value={cardAmount} onChange={e => setCardAmount(e.target.value)} placeholder="0" className="h-7 text-sm flex-1" />
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 w-20 shrink-0">
                          <ArrowRightLeft className="h-3 w-3 text-purple-600" /><span className="text-xs">O'tkazma</span>
                        </div>
                        <Input type="number" value={transferAmount} onChange={e => setTransferAmount(e.target.value)} placeholder="0" className="h-7 text-sm flex-1" />
                      </div>
                    </div>
                    {debtAmount > 0 && (
                      <div className="flex justify-between items-center p-1.5 rounded bg-red-100 border border-red-200">
                        <span className="text-xs text-red-600">Qarz qoladi:</span>
                        <span className="text-sm font-bold text-red-600">{fmt(debtAmount)}</span>
                      </div>
                    )}
                  </div>
                )}

              </div>
            )}

            {/* Total and checkout */}
            <div className="border-t pt-3 space-y-2">
              {discountTotal > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Chegirma:</span>
                  <span className="text-emerald-500">-{fmt(discountTotal)}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-lg font-bold">Jami:</span>
                <span className="text-2xl font-bold">{fmt(total)}</span>
              </div>
              <Button
                variant="success"
                className="w-full h-12 text-lg"
                disabled={submitting || checkoutBlocker !== null}
                onClick={handleCheckout}
              >
                <Receipt className="h-5 w-5 mr-2" />
                {submitting ? "Yuklanmoqda..." : checkoutBlocker ? checkoutBlocker : debtEnabled && debtAmount > 0 ? `Sotish (${fmt(debtAmount)} qarz)` : "Sotish"}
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
                  <CheckCircle2 className="h-5 w-5 text-emerald-500" /> Sotuv cheki
                </h3>
                <div className="flex items-center gap-1">
                  <select
                    value={receiptWidth}
                    onChange={e => { setReceiptWidth(e.target.value); localStorage.setItem("receipt_width", e.target.value); }}
                    className="h-8 rounded border border-input bg-input px-2 text-xs"
                  >
                    <option value="57mm">57mm</option>
                    <option value="58mm">58mm</option>
                    <option value="76mm">76mm</option>
                    <option value="80mm">80mm</option>
                  </select>
                  <Button size="sm" variant="outline" onClick={handlePrint}>
                    <Printer className="h-4 w-4 mr-1" /> Chop etish
                  </Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setReceipt(null); barcodeRef.current?.focus(); }}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Printable receipt */}
              <div ref={receiptRef} className="bg-white text-black p-4 rounded-lg text-xs font-mono space-y-2">
                {venueInfo.logoUrl && <img src={venueInfo.logoUrl} alt="logo" className="mx-auto max-w-[120px] max-h-[60px] mb-1" />}
                <div className="text-center font-bold text-sm">{venueInfo.name || "Do'kon"}</div>
                {venueInfo.address && <div className="text-center text-[10px] text-gray-500">{venueInfo.address}</div>}
                <div className="text-center text-[10px]">{receipt.date}</div>
                <div className="text-center text-[10px]">Chek {receipt.orderNum}</div>
                <div className="text-center text-[10px]">Kassir: {user?.name || "—"}</div>
                <div className="border-t border-dashed border-gray-400 my-2" />
                <table className="w-full">
                  <thead>
                    <tr className="text-[10px] text-gray-600">
                      <td>Mahsulot</td>
                      <td className="text-right">Summa</td>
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
                    <span>Chegirma:</span>
                    <span>-{fmt(receipt.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm">
                  <span>JAMI:</span>
                  <span>{fmt(receipt.total)}</span>
                </div>
                <div className="flex justify-between">
                  <span>To'lov:</span>
                  <span>{receipt.paymentType}</span>
                </div>
                {receipt.paidAmount > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>Berildi:</span>
                      <span>{fmt(receipt.paidAmount)}</span>
                    </div>
                    {receipt.change > 0 && (
                      <div className="flex justify-between">
                        <span>Qaytim:</span>
                        <span>{fmt(receipt.change)}</span>
                      </div>
                    )}
                  </>
                )}
                <div className="border-t border-dashed border-gray-400 my-2" />
                <div className="text-center text-[10px] text-gray-500">Xaridingiz uchun rahmat!</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

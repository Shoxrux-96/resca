import { useState, useRef, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  ShoppingCart, Trash2, Plus, Minus, Search,
  Barcode, CreditCard, Banknote, ArrowRightLeft, Receipt,
  X, Percent, Printer, CheckCircle2,
} from "lucide-react";

function fmt(n: number) {
  return new Intl.NumberFormat("uz-UZ").format(Math.round(n)) + " so'm";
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
  category: string;
  barcode: string | null;
  imageUrl: string | null;
  stock: number | null;
  isAvailable: boolean;
};

type CartItem = {
  product: Product;
  quantity: number;
  discountPct: number;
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
  const [paymentType, setPaymentType] = useState<"cash" | "card" | "transfer">("cash");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [paidAmount, setPaidAmount] = useState("");
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [showDiscount, setShowDiscount] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const venueId = user?.venueId;

  useEffect(() => {
    if (!venueId) return;
    apiFetch<Product[]>(`/api/venues/${venueId}/products`)
      .then(setProducts)
      .finally(() => setLoading(false));
  }, [venueId]);

  const addToCart = useCallback((product: Product) => {
    setCart(prev => {
      const existing = prev.find(c => c.product.id === product.id);
      if (existing) {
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
      return [...prev, { product, quantity: 1, discountPct: 0 }];
    });
  }, [toast]);

  const handleBarcodeScan = useCallback((code: string) => {
    if (!code.trim()) return;
    const found = products.find(p => p.barcode === code.trim());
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
        if (c.product.stock !== null && newQty > c.product.stock) {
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

  const removeFromCart = (productId: number) => {
    setCart(prev => prev.filter(c => c.product.id !== productId));
  };

  const subtotal = cart.reduce((sum, c) => sum + c.product.price * c.quantity, 0);
  const itemDiscounts = cart.reduce((sum, c) => sum + c.product.price * c.quantity * c.discountPct / 100, 0);
  const afterItemDiscount = subtotal - itemDiscounts;
  const globalDiscountAmount = afterItemDiscount * globalDiscount / 100;
  const total = afterItemDiscount - globalDiscountAmount;
  const paid = Number(paidAmount) || 0;
  const change = paymentType === "cash" ? Math.max(0, paid - total) : 0;

  const handleCheckout = async () => {
    if (cart.length === 0 || !venueId) return;
    setSubmitting(true);
    try {
      const orderData = await apiFetch<{ id: number }>(`/api/venues/${venueId}/orders`, {
        method: "POST",
        body: JSON.stringify({
          paymentType,
          items: cart.map(c => ({
            productId: c.product.id,
            quantity: c.quantity,
            discountPct: c.discountPct + globalDiscount,
          })),
        }),
      });
      const now = new Date();
      const receiptData: ReceiptData = {
        items: cart.map(c => ({
          name: c.product.name,
          qty: c.quantity,
          price: c.product.price,
          discount: c.discountPct + globalDiscount,
          total: c.product.price * c.quantity * (1 - (c.discountPct + globalDiscount) / 100),
        })),
        subtotal,
        discount: itemDiscounts + globalDiscountAmount,
        total,
        paymentType: paymentType === "cash" ? "Naqd" : paymentType === "card" ? "Karta" : "O'tkazma",
        paidAmount: paid,
        change,
        date: now.toLocaleString("uz-UZ"),
        orderNum: `#${orderData?.id || now.getTime().toString().slice(-6)}`,
      };
      setReceipt(receiptData);
      toast({ title: "Sotuv muvaffaqiyatli!" });

      // Reload products to get updated stock
      apiFetch<Product[]>(`/api/venues/${venueId}/products`).then(setProducts);
      setCart([]);
      setPaidAmount("");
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
    printWin.document.write(`
      <html><head><title>Chek</title>
      <style>body{font-family:monospace;font-size:12px;padding:10px;margin:0;width:280px}
      .center{text-align:center}.bold{font-weight:bold}.line{border-top:1px dashed #000;margin:6px 0}
      table{width:100%;border-collapse:collapse}td{padding:2px 0;vertical-align:top}
      .right{text-align:right}</style></head>
      <body>${receiptRef.current.innerHTML}</body></html>
    `);
    printWin.document.close();
    printWin.print();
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
                    <div className="text-xs text-muted-foreground">{p.category}</div>
                    <div className="font-bold text-sm mt-1">{fmt(p.price)}</div>
                    {p.stock !== null && (
                      <div className={`text-xs mt-0.5 ${p.stock <= 5 ? "text-red-500" : "text-muted-foreground"}`}>
                        Qoldiq: {p.stock}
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
                  onChange={e => setGlobalDiscount(Number(e.target.value))}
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
                      <div className="text-xs text-muted-foreground">{fmt(c.product.price)} × {c.quantity}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => updateQuantity(c.product.id, -1)}>
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-7 text-center text-sm font-bold">{c.quantity}</span>
                      <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => updateQuantity(c.product.id, 1)}>
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <div className="text-sm font-bold w-24 text-right">
                      {fmt(c.product.price * c.quantity * (1 - c.discountPct / 100))}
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

            {/* Payment type */}
            <div className="flex gap-1.5">
              {([["cash", "Naqd", Banknote], ["card", "Karta", CreditCard], ["transfer", "O'tkazma", ArrowRightLeft]] as const).map(([type, label, Icon]) => (
                <Button
                  key={type}
                  size="sm"
                  variant={paymentType === type ? "default" : "outline"}
                  onClick={() => setPaymentType(type)}
                  className="flex-1 text-xs"
                >
                  <Icon className="h-3.5 w-3.5 mr-1" /> {label}
                </Button>
              ))}
            </div>

            {/* Cash — paid amount & change */}
            {paymentType === "cash" && cart.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    type="number"
                    value={paidAmount}
                    onChange={e => setPaidAmount(e.target.value)}
                    placeholder="Berilgan summa"
                    className="h-9 text-sm"
                  />
                </div>
                {paid > 0 && paid >= total && (
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Qaytim:</div>
                    <div className="text-sm font-bold text-emerald-500">{fmt(change)}</div>
                  </div>
                )}
              </div>
            )}

            {/* Total and checkout */}
            <div className="border-t pt-3 space-y-2">
              {(itemDiscounts + globalDiscountAmount) > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Chegirma:</span>
                  <span className="text-emerald-500">-{fmt(itemDiscounts + globalDiscountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-lg font-bold">Jami:</span>
                <span className="text-2xl font-bold">{fmt(total)}</span>
              </div>
              <Button
                className="w-full h-12 text-lg bg-emerald-600 hover:bg-emerald-700"
                disabled={cart.length === 0 || submitting || (paymentType === "cash" && paid > 0 && paid < total)}
                onClick={handleCheckout}
              >
                <Receipt className="h-5 w-5 mr-2" />
                {submitting ? "Yuklanmoqda..." : "Sotish"}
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
                <div className="text-center font-bold text-sm">resca.uz</div>
                <div className="text-center text-[10px]">{receipt.date}</div>
                <div className="text-center text-[10px]">Chek {receipt.orderNum}</div>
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
                            {fmt(item.price)} × {item.qty}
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

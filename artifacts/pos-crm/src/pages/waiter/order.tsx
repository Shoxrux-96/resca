import { ProductPhoto } from "@/components/product-photo";
import { exactSum, formatNumber, roundTiyin } from "@/lib/money";
import { cartCount as countOf, WeightInput } from "@/components/pos-card";
import { MoveTableDialog } from "@/components/move-table-dialog";
import { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useLocation } from "wouter";
import {
  useListRooms,
  useListTables,
  useListProducts,
  getListRoomsQueryKey,
  getListTablesQueryKey,
  getListProductsQueryKey,
  getListOpenOrdersQueryKey,
  useListOpenOrders,
  useCreateOpenOrder,
  useCancelOpenOrder,
  type Product,
} from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowRightLeft, Search, Plus, Minus, Trash2, Save, X, ShoppingCart, CheckCircle, Ban,
  Send, ChefHat, UtensilsCrossed,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/api";
import { formatDateTime24 } from "@/lib/datetime";
import { tr, trv } from "@/lib/i18n";

type RoomBooking = {
  id: number; venueId: number; roomId: number; tableId?: number | null;
  customerName: string; customerPhone?: string | null;
  startAt: string; endAt: string; notes?: string | null;
  status: "active" | "completed" | "cancelled"; createdAt: string;
};

type CartItem = { product: Product; quantity: number };
type OrderItemEx = {
  id: number; productId: number; productName: string; quantity: number;
  unitPrice: number; discountPct: number; total: number;
  batchNumber: number | null; itemStatus: string;
};
type BatchGroup = { batchNumber: number; status: string; items: OrderItemEx[] };
type TableInfo = {
  id: number; number: number; name: string | null;
  roomId: number | null; roomName: string | null;
  isOccupied?: boolean; openOrderId?: number | null;
};

function fmt(n: number) {
  return formatNumber(n);
}

const ITEM_STATUS = {
  draft: { label: tr("Qoralama"), color: "text-muted-foreground bg-muted border-border/50" },
  sent: { label: tr("Oshxonada"), color: "text-yellow-400 bg-yellow-500/10 border-yellow-500/40" },
  preparing: { label: tr("Tayyorlanmoqda"), color: "text-orange-400 bg-orange-500/10 border-orange-500/40" },
  ready: { label: tr("Tayyor"), color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/40" },
  served: { label: tr("Yetkazildi"), color: "text-blue-400 bg-blue-500/10 border-blue-500/40" },
} as const;

export default function WaiterOrder() {
  const { tableId: tableIdStr } = useParams<{ tableId: string }>();
  const tableId = parseInt(tableIdStr ?? "0", 10);
  const [, setLocation] = useLocation();
  const { user, token } = useAuth();
  const venueId = user?.venueId ?? 0;
  const qc = useQueryClient();
  const { toast } = useToast();

  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("Barchasi");
  const [showCart, setShowCart] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [serveBusy, setServeBusy] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const { data: rooms } = useListRooms(venueId, {
    query: { enabled: !!venueId, queryKey: getListRoomsQueryKey(venueId) },
  });
  const { data: tables } = useListTables(venueId, {
    query: { enabled: !!venueId, queryKey: getListTablesQueryKey(venueId) },
  });
  const { data: products } = useListProducts(venueId, {
    query: { enabled: !!venueId, queryKey: getListProductsQueryKey(venueId) },
  });
  const { data: openOrders } = useListOpenOrders(venueId, {
    query: { enabled: !!venueId, queryKey: getListOpenOrdersQueryKey(venueId) },
  });
  const { data: bookings } = useQuery<RoomBooking[]>({
    queryKey: ["room-bookings", venueId],
    enabled: !!venueId && !!token,
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await fetch(`/api/venues/${venueId}/room-bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const now = new Date();
  const tableBooking = useMemo(() => {
    if (!bookings || !tableId) return null;
    return bookings.find((b) => {
      if (b.status !== "active") return false;
      if (b.tableId !== tableId) return false;
      return new Date(b.startAt) <= now && now <= new Date(b.endAt);
    }) ?? null;
  }, [bookings, tableId]);

  const createOpenOrder = useCreateOpenOrder();
  const cancelOpenOrder = useCancelOpenOrder();

  const tableInfo: TableInfo | null = useMemo(() => {
    if (!tables || !rooms || !tableId) return null;
    const table = tables.find((t) => t.id === tableId);
    if (!table) return null;
    const room = rooms.find((r) => r.id === table.roomId);
    return {
      id: table.id,
      number: table.number,
      name: table.name ?? null,
      roomId: table.roomId ?? null,
      roomName: room?.name ?? null,
    };
  }, [tables, rooms, tableId]);

  const allTableOrders = useMemo(() => {
    return (openOrders ?? []).filter((o) => o.tableId === tableId);
  }, [openOrders, tableId]);

  const [activeRoundIdx, setActiveRoundIdx] = useState(0);
  const [moving, setMoving] = useState(false);
  const existingOrder = allTableOrders[activeRoundIdx] ?? allTableOrders[0] ?? null;
  const orderCount = allTableOrders.length;

  // Check if this order belongs to the current waiter
  const isWaiterOwner = !existingOrder || existingOrder.waiterId === user?.id;

  // All items from all orders
  const orderItems = useMemo<OrderItemEx[]>(() => {
    if (!existingOrder) return [];
    return existingOrder.items.map((i: any) => ({
      ...i,
      batchNumber: i.batchNumber ?? null,
      itemStatus: i.itemStatus ?? "draft",
    }));
  }, [existingOrder]);

  const draftItems = useMemo(() => orderItems.filter((i) => i.itemStatus === "draft"), [orderItems]);
  const batches = useMemo<BatchGroup[]>(() => {
    const grouped = new Map<number, OrderItemEx[]>();
    for (const item of orderItems) {
      if (item.batchNumber != null && item.itemStatus !== "draft") {
        const list = grouped.get(item.batchNumber) ?? [];
        list.push(item);
        grouped.set(item.batchNumber, list);
      }
    }
    return Array.from(grouped.entries())
      .sort(([a], [b]) => a - b)
      .map(([batchNumber, items]) => ({
        batchNumber,
        status: items[0].itemStatus,
        items,
      }));
  }, [orderItems]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set((products ?? []).filter((p) => p.isAvailable && p.category).map((p) => p.category!)));
    return ["Barchasi", ...cats];
  }, [products]);

  const filteredProducts = useMemo(() =>
    (products ?? []).filter((p) => {
      if (!p.isAvailable) return false;
      const matchCat = activeCategory === "Barchasi" || p.category === activeCategory;
      const matchSearch = !search.trim() || p.name.toLowerCase().includes(search.toLowerCase());
      return matchCat && matchSearch;
    }),
    [products, activeCategory, search]
  );

  const addProduct = (product: Product) => {
    if (product.isScale) setShowCart(true); // telefonda og'irlik maydoni savat oynasida
    setCart((prev) => {
      const ex = prev.find((i) => i.product.id === product.id);
      if (product.isScale) return ex ? prev : [...prev, { product, quantity: 0 }]; // og'irligi savatda yoziladi
      return ex ? prev.map((i) => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i) : [...prev, { product, quantity: 1 }];
    });
  };

  const changeQty = (productId: number, delta: number) => {
    setCart((prev) => prev.map((i) => i.product.id === productId ? { ...i, quantity: i.quantity + delta } : i).filter((i) => i.quantity > 0));
  };

  const setWeight = (productId: number, quantity: number) => setCart((prev) => prev.map((i) => (i.product.id === productId ? { ...i, quantity } : i)));
  const unweighed = () => {
    const found = cart.find((i) => !i.quantity);
    if (found) setShowCart(true);
    if (found) toast({ title: tr("{0}: og'irligini yozing", found.product.name), variant: "destructive" });
    return !!found;
  };

  const removeItem = (productId: number) => setCart((prev) => prev.filter((i) => i.product.id !== productId));
  const total = Number(exactSum(cart.map((i) => roundTiyin(i.product.price * i.quantity))));
  const cartCount = countOf(cart);
  const orderTotal = orderItems.reduce((s, i) => s + i.total, 0);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: getListOpenOrdersQueryKey(venueId) });
  };

  const handleSave = async () => {
    if (cart.length === 0) { toast({ title: tr("Mahsulot qo'shing"), variant: "destructive" }); return; }
    if (unweighed()) return;
    if (tableBooking && !existingOrder) {
      toast({ title: tr("Bu stol bron qilingan ({0})", tableBooking.customerName), variant: "destructive" });
      return;
    }
    const items = cart.map((i) => ({ productId: i.product.id, quantity: i.quantity }));
    const onSuccess = () => {
      setCart([]);
      invalidate();
      toast({ title: tr("Mahsulotlar saqlandi"), variant: "default" });
    };
    const onError = (err: any) => {
      const status = err?.status ?? err?.response?.status ?? 0;
      const msg = status === 409
        ? tr("Bu stol boshqa afitsiant tomonidan xizmat ko'rsatilmoqda")
        : status === 403
        ? tr("Bu sizning mijozingiz emas")
        : err?.data?.error ?? tr("Xatolik");
      toast({ title: msg, variant: "destructive" });
    };

    if (existingOrder) {
      try {
        const r = await fetch(`/api/venues/${venueId}/open-orders/${existingOrder.id}/items`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ items }),
        });
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          if (r.status === 403) throw new Error(tr("Bu sizning mijozingiz emas"));
          if (r.status === 409) throw new Error(tr("Bu stol boshqa afitsiant tomonidan xizmat ko'rsatilmoqda"));
          throw new Error(err.detail || tr("Xatolik"));
        }
        onSuccess();
      } catch (e: any) {
        toast({ title: e.message || tr("Xatolik"), variant: "destructive" });
      }
    } else {
      createOpenOrder.mutate(
        { venueId, data: { tableId, tableNumber: tableInfo?.number ?? null, roomId: tableInfo?.roomId ?? null, roomName: tableInfo?.roomName ?? null, items } },
        { onSuccess, onError }
      );
    }
  };

  useEffect(() => {
    if (orderCount > 0 && activeRoundIdx >= orderCount) {
      setActiveRoundIdx(orderCount - 1);
    }
  }, [orderCount, activeRoundIdx]);

  const handleNewRound = () => {
    if (cart.length === 0) { toast({ title: tr("Avval mahsulot qo'shing"), variant: "destructive" }); return; }
    if (unweighed()) return;
    if (tableBooking && !existingOrder) {
      toast({ title: tr("Bu stol bron qilingan ({0})", tableBooking.customerName), variant: "destructive" });
      return;
    }
    const items = cart.map((i) => ({ productId: i.product.id, quantity: i.quantity }));
    createOpenOrder.mutate(
      { venueId, data: { tableId, tableNumber: tableInfo?.number ?? null, roomId: tableInfo?.roomId ?? null, roomName: tableInfo?.roomName ?? null, items } },
      {
        onSuccess: () => {
          setCart([]);
          invalidate();
          toast({ title: tr("Yangi tur qo'shildi"), variant: "default" });
        },
        onError: (err: any) => {
          const status = err?.status ?? err?.response?.status ?? 0;
          const msg = status === 409
            ? tr("Bu stol boshqa afitsiant tomonidan xizmat ko'rsatilmoqda")
            : status === 403
            ? tr("Bu sizning mijozingiz emas")
            : err?.data?.error ?? tr("Xatolik");
          toast({ title: msg, variant: "destructive" });
        },
      }
    );
  };

  const handleSendBatch = async () => {
    if (!existingOrder) return;
    setSendBusy(true);
    try {
      const r = await fetch(`/api/venues/${venueId}/open-orders/${existingOrder.id}/send-batch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        if (r.status === 403) throw new Error(tr("Bu sizning mijozingiz emas"));
        throw new Error(err.detail || tr("Xatolik"));
      }
      invalidate();
      toast({ title: tr("Oshxonaga yuborildi"), variant: "default" });
    } catch (e: any) {
      toast({ title: e.message || tr("Xatolik"), variant: "destructive" });
    } finally {
      setSendBusy(false);
    }
  };

  const handleServeBatch = async (batchNumber: number) => {
    if (!existingOrder) return;
    setServeBusy(batchNumber);
    try {
      const r = await fetch(`/api/venues/${venueId}/open-orders/${existingOrder.id}/batch/${batchNumber}/serve`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        if (r.status === 403) throw new Error(tr("Bu sizning mijozingiz emas"));
        throw new Error(err.detail || tr("Xatolik"));
      }
      invalidate();
      toast({ title: tr("Yetkazildi"), variant: "default" });
    } catch (e: any) {
      toast({ title: e.message || tr("Xatolik"), variant: "destructive" });
    } finally {
      setServeBusy(null);
    }
  };

  const handleCancel = () => {
    if (!existingOrder) { setLocation("/waiter/orders"); return; }
    if (!confirm(tr("Bu buyurtmani bekor qilasizmi?"))) return;
    cancelOpenOrder.mutate({ venueId, orderId: existingOrder.id }, {
      onSuccess: () => {
        invalidate();
        setLocation("/waiter/orders");
      },
      onError: (err: any) => {
        toast({ title: errorText(err), variant: "destructive" });
      },
    });
  };

  const handleWaiterClose = async () => {
    if (!existingOrder) return;
    if (!confirm(tr("Buyurtmani yopish va kassirga topshirishni tasdiqlaysizmi?"))) return;
    try {
      const r = await fetch(`/api/venues/${venueId}/open-orders/${existingOrder.id}/waiter-close`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        if (r.status === 403) throw new Error(tr("Bu sizning mijozingiz emas"));
        throw new Error(err.detail || tr("Xatolik"));
      }
      invalidate();
      setSaved(true);
      setTimeout(() => setLocation("/waiter/orders"), 1400);
    } catch (e: any) {
      toast({ title: e.message || tr("Xatolik"), variant: "destructive" });
    }
  };

  if (saved) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-background z-50">
        <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center mb-5">
          <CheckCircle className="h-12 w-12 text-emerald-400" />
        </div>
        <p className="text-2xl font-bold text-foreground">{tr("Buyurtma yopildi!")}</p>
        <p className="text-muted-foreground mt-2">{tr("Kassirga topshirildi")}</p>
      </div>
    );
  }

  if (existingOrder && !isWaiterOwner) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-background z-50">
        <div className="w-20 h-20 rounded-full bg-red-500/10 flex items-center justify-center mb-5">
          <Ban className="h-12 w-12 text-red-400" />
        </div>
        <p className="text-2xl font-bold text-foreground">{tr("Bu sizning mijozingiz emas")}</p>
        <p className="text-muted-foreground mt-2 text-center max-w-xs">
          {tr("Ushbu buyurtma boshqa afitsiant tomonidan xizmat ko'rsatilmoqda")}
        </p>
        <button
          onClick={() => setLocation("/waiter/orders")}
          className="mt-6 px-6 py-2.5 bg-primary hover:bg-primary/90 rounded-xl text-primary-foreground text-sm font-semibold active:scale-95 transition-all"
        >
          {tr("Ortga qaytish")}
        </button>
      </div>
    );
  }

  const isBusy = createOpenOrder.isPending || sendBusy;

  return (
    <div className="fixed inset-0 flex flex-col bg-background overflow-hidden">
      {moving && existingOrder && (
        <MoveTableDialog venueId={venueId} order={existingOrder} onClose={() => setMoving(false)}
          onMoved={(id) => { setMoving(false); setActiveRoundIdx(0); setLocation(`/waiter/table/${id}`); }} />
      )}
      <header className="flex items-center gap-3 px-4 h-14 border-b border-border bg-card shrink-0">
        <button
          onClick={() => setLocation("/waiter/orders")}
          className="p-2 -ml-1 rounded-xl text-muted-foreground hover:text-foreground hover:bg-accent active:scale-95 transition-all"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-foreground text-base leading-tight">
            {tableInfo ? tr("Stol #{0}", tableInfo.number) : tr("Buyurtma")}
            {tableInfo?.name ? ` · ${tableInfo.name}` : ""}
          </p>
          {tableInfo?.roomName && (
            <p className="text-xs text-muted-foreground leading-none mt-0.5">{tableInfo.roomName}</p>
          )}
        </div>
        {existingOrder && orderCount > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            {allTableOrders.map((o, i) => (
              <button
                key={o.id}
                onClick={() => setActiveRoundIdx(i)}
                className={`text-xs font-bold px-2 py-1 rounded-lg transition-all ${
                  i === activeRoundIdx
                    ? "bg-primary text-primary-foreground"
                    : "bg-card border border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                #{o.id}
              </button>
            ))}
          </div>
        )}
        <button
          onClick={() => setShowCart(true)}
          className="relative p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-accent active:scale-95 transition-all"
        >
          <ShoppingCart className="h-5 w-5" />
          {cartCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4.5 h-4.5 bg-primary text-primary-foreground text-[10px] font-bold rounded-full flex items-center justify-center leading-none px-1">
              {cartCount}
            </span>
          )}
        </button>
      </header>

      {/* Round selector bar */}
      {orderCount > 1 && (
        <div className="bg-muted border-b border-border px-4 py-2 flex items-center gap-2 overflow-x-auto shrink-0">
          <span className="text-xs text-muted-foreground shrink-0">{tr("Turlar:")}</span>
          {allTableOrders.map((o, i) => (
            <button
              key={o.id}
              onClick={() => setActiveRoundIdx(i)}
              className={`shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg transition-all ${
                i === activeRoundIdx
                  ? "bg-primary text-primary-foreground"
                  : "bg-card border border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              #{o.id}
            </button>
          ))}
          <button
            onClick={handleNewRound}
            disabled={cart.length === 0 || createOpenOrder.isPending}
            className="shrink-0 flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground transition-all ml-auto"
          >
            <Plus className="h-3 w-3" />
            {tr("Yangi tur")}
          </button>
        </div>
      )}

      {tableBooking && !existingOrder && (
        <div className="bg-yellow-500/10 border-b border-yellow-600/30 px-4 py-2.5 flex items-center gap-2.5 shrink-0">
          <Ban className="h-4 w-4 text-yellow-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-yellow-400">{tr("Stol bron qilingan")}</p>
            <p className="text-xs text-yellow-200/80">
              {tableBooking.customerName}
              {tableBooking.customerPhone && <> · {tableBooking.customerPhone}</>}
            </p>
            <p className="text-[10px] text-yellow-200/60">
              {tr("{0} - {1} · Bron: {2}", formatDateTime24(tableBooking.startAt), formatDateTime24(tableBooking.endAt), formatDateTime24(tableBooking.createdAt))}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Search + Categories */}
          <div className="px-3 pt-3 pb-2 shrink-0">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr("Mahsulot qidiring...")}
                className="w-full pl-9 pr-9 py-2.5 bg-card border border-input text-foreground rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition"
              />
              {search && (
                <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          {categories.length > 1 && (
            <div className="flex gap-2 px-3 pb-2 overflow-x-auto shrink-0 scrollbar-none">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all active:scale-95 ${
                    activeCategory === cat
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-card border border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {trv(cat)}
                </button>
              ))}
            </div>
          )}

          {/* Products grid */}
          <div className="flex-1 overflow-y-auto px-3 pb-3">
            {filteredProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                <Search className="h-10 w-10 mb-3 opacity-20" />
                <p className="text-sm">{tr("Mahsulot topilmadi")}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {filteredProducts.map((product) => {
                  const inCart = cart.find((i) => i.product.id === product.id);
                  return (
                    <button
                      key={product.id}
                      onClick={() => addProduct(product)}
                      className={`relative flex flex-col items-start p-3 rounded-xl border text-left transition-all active:scale-[0.97] ${
                        inCart
                          ? "border-primary/50 bg-primary/10"
                          : "border-border bg-card hover:border-border/80 hover:bg-accent/50"
                      }`}
                    >
                      {inCart && (
                        <span className="absolute top-2 right-2 w-5 h-5 bg-primary text-primary-foreground text-[10px] font-bold rounded-full flex items-center justify-center leading-none z-10">
                          {product.isScale ? "⚖" : inCart.quantity}
                        </span>
                      )}
                      <div className="mb-2 aspect-square w-full overflow-hidden rounded-lg"><ProductPhoto url={product.imageUrl} category={product.category} cafe /></div>
                      <p className="text-sm font-semibold text-foreground leading-tight line-clamp-2">{product.name}</p>
                      {product.category && (
                        <p className="text-xs text-muted-foreground mt-0.5">{trv(product.category)}</p>
                      )}
                      <p className="text-sm font-bold text-primary mt-1.5">{tr("{0} so'm", fmt(product.price))}{product.isScale ? ` / ${trv(product.unit)}` : ""}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Desktop right panel: Batches + Cart */}
        <div className="hidden lg:flex w-80 border-l border-border bg-card flex-col shrink-0">
          <BatchPanel
            draftItems={draftItems}
            batches={batches}
            orderTotal={orderTotal}
            onMove={() => setMoving(true)}
            existingOrder={existingOrder}
            cart={cart}
            total={total}
            isBusy={isBusy}
            sendBusy={sendBusy}
            serveBusy={serveBusy}
            cancelPending={cancelOpenOrder.isPending}
            onChangeQty={changeQty}
            onWeight={setWeight}
            onRemove={removeItem}
            onSave={handleSave}
            onSendBatch={handleSendBatch}
            onServeBatch={handleServeBatch}
            onCancel={handleCancel}
            onWaiterClose={handleWaiterClose}
          />
        </div>
      </div>

      {/* Mobile: Floating action bar */}
      <div className="lg:hidden shrink-0 border-t border-border bg-card px-4 py-3 flex gap-2">
        {existingOrder && (
          <button
            onClick={handleCancel}
            disabled={cancelOpenOrder.isPending}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-red-500/40 text-red-400 text-sm font-medium hover:bg-red-500/10 active:scale-95 transition-all disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            {tr("Bekor")}
          </button>
        )}
        {existingOrder && draftItems.length > 0 && (
          <button
            onClick={handleSendBatch}
            disabled={sendBusy}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-yellow-600 hover:bg-yellow-700 disabled:opacity-50 text-white text-sm font-semibold active:scale-[0.98] transition-all"
          >
            <Send className="h-4 w-4" />
            {sendBusy ? "..." : tr("Oshxonaga")}
          </button>
        )}
        {existingOrder && cart.length > 0 && orderCount > 0 && (
          <button
            onClick={handleNewRound}
            disabled={cart.length === 0 || createOpenOrder.isPending}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground text-sm font-semibold active:scale-[0.98] transition-all"
          >
            <Plus className="h-4 w-4" />
            {createOpenOrder.isPending ? "..." : tr("Yangi tur")}
          </button>
        )}
        <button
          onClick={handleSave}
          disabled={cart.length === 0 || isBusy}
          className="flex-1 flex items-center justify-between px-4 py-2.5 bg-primary hover:bg-primary/90 disabled:opacity-50 rounded-xl text-primary-foreground text-sm font-semibold active:scale-[0.98] transition-all"
        >
          <span className="flex items-center gap-2">
            <Save className="h-4 w-4" />
            {isBusy ? tr("Saqlanmoqda...") : existingOrder ? tr("Qo'shish") : tr("Saqlash")}
          </span>
          {cart.length > 0 && (
            <span className="bg-white/20 px-2 py-0.5 rounded-lg text-xs font-bold">
              {tr("{0} so'm", fmt(total))}
            </span>
          )}
        </button>
      </div>

      {/* Mobile cart bottom sheet */}
      {showCart && (
        <>
          <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setShowCart(false)} />
          <div className="fixed bottom-0 left-0 right-0 z-50 bg-card border-t border-border rounded-t-2xl max-h-[85vh] flex flex-col lg:hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
              <h3 className="font-bold text-foreground flex items-center gap-2">
                <ShoppingCart className="h-4 w-4" />
                {tr("Savat ({0} ta)", cartCount)}
              </h3>
              <button onClick={() => setShowCart(false)} className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <BatchPanel
                draftItems={draftItems}
                batches={batches}
                orderTotal={orderTotal}
                onMove={() => { setShowCart(false); setMoving(true); }}
                existingOrder={existingOrder}
                cart={cart}
                total={total}
                isBusy={isBusy}
                sendBusy={sendBusy}
                serveBusy={serveBusy}
                cancelPending={cancelOpenOrder.isPending}
                onChangeQty={changeQty}
                onWeight={setWeight}
                onRemove={removeItem}
                onSave={() => { setShowCart(false); handleSave(); }}
                onSendBatch={() => { setShowCart(false); handleSendBatch(); }}
                onServeBatch={handleServeBatch}
                onCancel={() => { setShowCart(false); handleCancel(); }}
                onWaiterClose={() => { setShowCart(false); handleWaiterClose(); }}
                compact
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function BatchPanel({
  draftItems, batches, orderTotal, existingOrder,
  cart, total, isBusy, sendBusy, serveBusy, cancelPending,
  onChangeQty, onWeight, onRemove, onSave, onSendBatch, onServeBatch, onCancel, onWaiterClose, onMove, compact,
}: {
  draftItems: OrderItemEx[];
  batches: BatchGroup[];
  orderTotal: number;
  existingOrder: any;
  cart: CartItem[];
  total: number;
  isBusy: boolean;
  sendBusy: boolean;
  serveBusy: number | null;
  cancelPending: boolean;
  onChangeQty: (id: number, d: number) => void;
  onWeight: (id: number, quantity: number) => void;
  onRemove: (id: number) => void;
  onSave: () => void;
  onSendBatch: () => void;
  onServeBatch: (batchNumber: number) => void;
  onCancel: () => void;
  onWaiterClose: () => void;
  onMove: () => void;
  compact?: boolean;
}) {
  const pct = existingOrder?.servicePct ?? 0;
  const service = roundTiyin((orderTotal * pct) / 100) + roundTiyin((total * pct) / 100);
  const grandTotal = roundTiyin(orderTotal + total + service);

  return (
    <>
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Draft items (not sent to kitchen) */}
        {draftItems.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">{tr("Qoralama")}</p>
              <button
                onClick={onSendBatch}
                disabled={sendBusy}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-yellow-600 hover:bg-yellow-700 disabled:opacity-50 text-white text-xs font-medium transition-all"
              >
                <Send className="h-3 w-3" />
                {sendBusy ? "..." : tr("Oshxonaga")}
              </button>
            </div>
            {draftItems.map((item) => (
              <div key={`d-${item.id}`} className="flex items-center gap-2 bg-muted rounded-xl px-3 py-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{item.productName}</p>
                  <p className="text-xs text-muted-foreground">
                    {tr("{0} × {1} = {2} so'm", fmt(item.unitPrice), formatNumber(item.quantity), fmt(item.total))}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Sent batches */}
        {batches.map((batch) => {
          const st = ITEM_STATUS[batch.status as keyof typeof ITEM_STATUS] ?? ITEM_STATUS.sent;
          return (
            <div key={batch.batchNumber} className="space-y-1.5 rounded-xl border border-border/50 bg-muted p-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-foreground">#{batch.batchNumber}</span>
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${st.color}`}>
                    {st.label}
                  </span>
                </div>
                {batch.status === "ready" && (
                  <button
                    onClick={() => onServeBatch(batch.batchNumber)}
                    disabled={serveBusy === batch.batchNumber}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium transition-all"
                  >
                    <UtensilsCrossed className="h-3 w-3" />
                    {serveBusy === batch.batchNumber ? "..." : tr("Yetkazish")}
                  </button>
                )}
              </div>
              {batch.items.map((item) => (
                <div key={`b${batch.batchNumber}-${item.id}`} className="flex items-center gap-2 bg-muted rounded-lg px-2.5 py-1.5">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{item.productName}</p>
                    <p className="text-xs text-muted-foreground">
                      {tr("{0} × {1} = {2} so'm", fmt(item.unitPrice), formatNumber(item.quantity), fmt(item.total))}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          );
        })}

        {/* New cart items */}
        {cart.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">{tr("Yangi")}</p>
            {cart.map((item) => (
              <div key={`c-${item.product.id}`} className="flex items-center gap-2 bg-muted rounded-xl px-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{item.product.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {tr("{0} × {1} = {2} so'm", fmt(item.product.price), formatNumber(item.quantity), fmt(roundTiyin(item.product.price * item.quantity)))}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {item.product.isScale ? <WeightInput value={item.quantity} unit={item.product.unit} name={item.product.name} onChange={(q) => onWeight(item.product.id, q)} /> : <>
                  <button onClick={() => onChangeQty(item.product.id, -1)} className="w-7 h-7 flex items-center justify-center bg-muted hover:bg-accent rounded-lg text-foreground active:scale-90 transition-transform">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-6 text-center text-sm font-bold text-foreground">{item.quantity}</span>
                  <button onClick={() => onChangeQty(item.product.id, 1)} className="w-7 h-7 flex items-center justify-center bg-muted hover:bg-accent rounded-lg text-foreground active:scale-90 transition-transform">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  </>}
                  <button onClick={() => onRemove(item.product.id)} className="w-7 h-7 flex items-center justify-center bg-red-500/10 hover:bg-red-500/10 rounded-lg text-red-400 ml-0.5 active:scale-90 transition-transform">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {cart.length === 0 && draftItems.length === 0 && batches.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <ShoppingCart className="h-10 w-10 mb-3 opacity-20" />
            <p className="text-sm">{tr("Mahsulot qo'shing")}</p>
          </div>
        )}
      </div>

      {/* Total + Actions */}
      <div className={`border-t border-border p-4 space-y-3 shrink-0 ${compact ? "pb-6" : ""}`}>
        {service > 0 && (
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>{tr("Xizmat haqi {0}%:", fmt(pct))}</span><span>{tr("{0} so'm", fmt(service))}</span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground text-sm">{tr("Jami:")}</span>
          <span className="text-xl font-bold text-foreground">{tr("{0} so'm", fmt(grandTotal))}</span>
        </div>
        {cart.length > 0 && (
          <button
            onClick={onSave}
            disabled={isBusy}
            className="w-full flex items-center justify-center gap-2 py-3 bg-primary hover:bg-primary/90 disabled:opacity-50 rounded-xl text-primary-foreground text-sm font-bold active:scale-[0.98] transition-all"
          >
            <Save className="h-4 w-4" />
            {isBusy ? tr("Saqlanmoqda...") : tr("Savatni saqlash")}
          </button>
        )}
        {existingOrder && !existingOrder.waiterClosed && (
          <>
            <button
              onClick={onMove}
              className="w-full flex items-center justify-center gap-2 py-2.5 border border-border text-foreground rounded-xl text-sm font-medium hover:bg-accent active:scale-[0.98] transition-all"
            >
              <ArrowRightLeft className="h-4 w-4" />
              {tr("Stolni almashtirish")}
            </button>
            <button
              onClick={onWaiterClose}
              className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-600 hover:bg-emerald-700 rounded-xl text-white text-sm font-bold active:scale-[0.98] transition-all"
            >
              <CheckCircle className="h-4 w-4" />
              {tr("Buyurtmani yopish")}
            </button>
            <button
              onClick={onCancel}
              disabled={cancelPending}
              className="w-full flex items-center justify-center gap-2 py-2.5 border border-red-500/40 text-red-400 rounded-xl text-sm font-medium hover:bg-red-500/10 active:scale-[0.98] transition-all disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              {tr("Bekor qilish")}
            </button>
          </>
        )}
      </div>
    </>
  );
}

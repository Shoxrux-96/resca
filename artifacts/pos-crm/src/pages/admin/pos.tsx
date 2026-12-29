import { useState, useRef, useEffect, useMemo } from "react";
import {
  useListProducts, useListCustomers, useListTables, useListRooms, useListOpenOrders,
  getListCustomersQueryKey, getListProductsQueryKey, getListTablesQueryKey, getListRoomsQueryKey, getListOpenOrdersQueryKey,
  type Product, type Table, type Room, type ActiveOrder,
} from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useVenueSettings } from "@/hooks/use-venue-settings";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { localPhone } from "@/components/phone-input";
import { PaymentFields, usePayment, type Payment } from "@/components/payment-fields";
import { cartCount, PosCard, PosCategories, PosTabs, POS_GRID, POS_PAGE, WeightInput } from "@/components/pos-card";
import { ProductPhoto } from "@/components/product-photo";
import { Search, Plus, Minus, Trash2, Printer, CheckCircle, X, Percent, ShoppingCart, DoorOpen, Table2, ClipboardList, Receipt } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { QRCodeSVG } from "qrcode.react";
import { formatDateTime24 } from "@/lib/datetime";
import { apiFetch } from "@/lib/api";
import { bills, place } from "@/lib/cafe-bills";
import { findByScan } from "@/lib/scan-code";
import { BillDialog } from "./bill-dialog";
import { exactSum, formatMoney, formatNumber, roundTiyin } from "@/lib/money";
import { tr, trv } from "@/lib/i18n";

type CartItem = { product: Product; quantity: number; discount: number };

type ReceiptData = {
  orderId: number;
  items: { name: string; quantity: number; price: number; discount: number; total: number }[];
  subtotal: number;
  discount: number;
  /** Xizmat haqi, total ichida */
  service: number;
  total: number;
  split: { cash: number; card: number; transfer: number; debt: number };
  /** Mijoz bergan pul va qaytimi */
  paid: number;
  change: number;
  customerName?: string;
  place: string;
  date: Date;
};

type TableSelection = { roomId: number | null; roomName: string | null; tableId: number | null; tableNumber: number | null };

const cartBadge = (c?: CartItem) => c && (c.product.isScale ? "⚖" : c.quantity);
const itemTotal = (c: CartItem) => roundTiyin((c.product.price * c.quantity * (100 - c.discount)) / 100);
const percent = (value: string) => Math.min(100, Math.max(0, roundTiyin(Number(value) || 0)));
const tableText = (t: TableSelection) => (t.tableNumber ? [t.roomName, tr("Stol {0}", t.tableNumber)].filter(Boolean).join(" · ") : "");
const fmt = formatNumber;

/* ── Thermal Fiscal Receipt ──────────────────────────────── */
function ThermalReceipt({ data, venueName, logoUrl, cashier, onClose, showQr, showLogo }: { data: ReceiptData; venueName: string; logoUrl?: string; cashier: string; onClose: () => void; showQr: boolean; showLogo: boolean }) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const dateStr = data.date.toLocaleString("uz-UZ", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const checkNum = String(data.orderId).padStart(6, "0");

  const qrData = JSON.stringify({
    id: data.orderId,
    venue: venueName,
    total: data.total,
    date: data.date.toISOString().slice(0, 10),
  });

  const parts = ([[tr("Naqd pul:"), data.split.cash], [tr("Bank kartasi:"), data.split.card], [tr("O'tkazma:"), data.split.transfer], [tr("Qarz:"), data.split.debt]] as const).filter(([, sum]) => sum > 0);

  const handlePrint = () => {
    const win = window.open("", "_blank", "width=400,height=600");
    if (!win) return;
    const content = receiptRef.current?.innerHTML ?? "";
    win.document.write(`<!DOCTYPE html><html><head>
      <meta charset="utf-8"/>
      <title>${tr("CHEK #")}${checkNum}</title>
      <style>
        * { margin:0; padding:0; box-sizing:border-box; }
        @page { margin: 0; }
        body {
          font-family: 'Courier New', 'Courier', monospace;
          font-size: 10px;
          max-width: 100%;
          background: #fff;
          color: #000;
          padding: 2mm 3mm;
          line-height: 1.35;
          print-color-adjust: exact;
          -webkit-print-color-adjust: exact;
        }
        .c { text-align: center; }
        .r { text-align: right; }
        .b { font-weight: bold; }
        .dash { border-top: 1px dashed #000; margin: 2mm 0; }
        .solid { border-top: 1px solid #000; margin: 2mm 0; }
        .dbl { border-top: 3px double #000; margin: 2mm 0; }
        .row { display: flex; justify-content: space-between; line-height: 1.4; }
        .xl { font-size: 13px; font-weight: bold; }
        .sm { font-size: 8px; }
        .qr { display: flex; justify-content: center; margin: 2mm 0; }
        canvas, svg { display: block; max-width: 100%; }
      </style>
      </head><body>${content}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); win.close(); }, 400);
  };

  const Dash = () => <div style={{ borderTop: "1px dashed #000", margin: "4px 0" }} />;
  const Solid = () => <div style={{ borderTop: "1px solid #000", margin: "4px 0" }} />;
  const Dbl = () => <div style={{ borderTop: "3px double #000", margin: "4px 0" }} />;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-xs w-full">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <CheckCircle className="h-5 w-5 text-green-600" />
            <span className="font-semibold text-gray-800 text-sm">{tr("Sotuv muvaffaqiyatli!")}</span>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 p-1">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto max-h-[72vh] p-3 bg-gray-50">
          <div
            ref={receiptRef}
            className="bg-white mx-auto p-3 shadow-inner"
            style={{ fontFamily: "'Courier New', monospace", fontSize: "10px", maxWidth: "300px", color: "#000", lineHeight: "1.35" }}
          >
            <div style={{ textAlign: "center", marginBottom: "2px" }}>
              {showLogo && logoUrl && (
                <img
                  src={logoUrl}
                  alt={venueName}
                  style={{ maxWidth: "80px", maxHeight: "40px", margin: "0 auto 4px", objectFit: "contain" }}
                />
              )}
              <div style={{ fontWeight: "bold", fontSize: "14px", letterSpacing: "1px" }}>
                {venueName.toUpperCase()}
              </div>
              <div style={{ fontSize: "9px", color: "#555" }}>{tr("Savdo cheki / Товарный чек")}</div>
            </div>
            <Solid />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px" }}>
              <span>{tr("CHEK:")}{" "}<b>#{checkNum}</b></span>
              <span>{dateStr}</span>
            </div>
            {data.customerName && (
              <div style={{ fontSize: "9px" }}>{tr("Mijoz:")}{" "}<b>{data.customerName}</b></div>
            )}
            {data.place && <div style={{ fontSize: "9px" }}>{tr("Joy:")}{" "}<b>{data.place}</b></div>}
            <div style={{ fontSize: "9px" }}>{tr("Kassir: {0}", cashier)}</div>
            <Dash />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px", color: "#555" }}>
              <span style={{ flex: 1 }}>{tr("MAHSULOT")}</span>
              <span style={{ width: "70px", textAlign: "right" }}>{tr("SUMMA")}</span>
            </div>
            <Dash />
            {data.items.map((item, i) => (
              <div key={i} style={{ marginBottom: "3px" }}>
                <div style={{ fontWeight: "bold", fontSize: "10px" }}>{i + 1}. {item.name}</div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px" }}>
                  <span>{fmt(item.quantity)} × {fmt(item.price)}{item.discount > 0 ? ` (-${item.discount}%)` : ""}</span>
                  <span style={{ fontWeight: "bold" }}>{fmt(item.total)}</span>
                </div>
              </div>
            ))}
            <Dash />
            {data.discount > 0 && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px" }}>
                  <span>{tr("Jami (chegirmasiz):")}</span>
                  <span>{tr("{0} so'm", fmt(data.subtotal))}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px", color: "#c00" }}>
                  <span>{tr("Chegirma:")}</span>
                  <span>{tr("-{0} so'm", fmt(data.discount))}</span>
                </div>
              </>
            )}
            {data.service > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px" }}>
                <span>{tr("Xizmat haqi:")}</span>
                <span>{tr("{0} so'm", fmt(data.service))}</span>
              </div>
            )}
            <Dbl />
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", fontSize: "14px" }}>
              <span>{tr("JAMI:")}</span>
              <span>{tr("{0} so'm", fmt(data.total))}</span>
            </div>
            <Dbl />
            {parts.map(([label, sum]) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", fontSize: "9px" }}><span>{label}</span><span style={{ fontWeight: "bold" }}>{tr("{0} so'm", fmt(sum))}</span></div>
            ))}
            {data.change > 0 && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px" }}><span>{tr("Berildi:")}</span><span>{tr("{0} so'm", fmt(data.paid))}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px" }}><span>{tr("Qaytim:")}</span><span>{tr("{0} so'm", fmt(data.change))}</span></div>
              </>
            )}
            <Dash />
            {showQr && (
              <>
                <div style={{ display: "flex", justifyContent: "center", margin: "4px 0" }}>
                  <QRCodeSVG value={qrData} size={72} level="M" />
                </div>
                <div style={{ textAlign: "center", fontSize: "8px", color: "#555" }}>{tr("Chekni skaner qiling")}</div>
              </>
            )}
            <Solid />
            <div style={{ textAlign: "center", fontSize: "9px", marginTop: "3px" }}>
              <div style={{ fontWeight: "bold" }}>{tr("✦ XARID UCHUN RAHMAT ✦")}</div>
            </div>
          </div>
        </div>

        <div className="flex gap-2 p-3 border-t border-gray-200">
          <Button onClick={handlePrint} className="flex-1 text-sm gap-1.5">
            <Printer className="h-3.5 w-3.5" />
            {tr("Chop etish")}
          </Button>
          <Button variant="outline" onClick={onClose} className="flex-1 text-sm">
            {tr("Yopish")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ── Main POS Page ────────────────────────────────────────── */
type RoomBooking = {
  id: number; venueId: number; roomId: number; tableId?: number | null;
  customerName: string; customerPhone?: string | null;
  startAt: string; endAt: string; notes?: string | null;
  status: "active" | "completed" | "cancelled"; createdAt: string;
};
const NO_TABLE: TableSelection = { roomId: null, roomName: null, tableId: null, tableNumber: null };
const POLL = 60_000; // o'zgarishlar jonli signal (lib/live.ts) bilan keladi, bu faqat zaxira

export default function AdminPos() {
  const { user } = useAuth();
  const venueId = user?.venueId ?? 0, base = `/api/venues/${venueId}`;
  const { data: settings } = useVenueSettings();
  const { data: venue } = useQuery({ queryKey: ["venue", venueId], enabled: !!venueId, queryFn: () => apiFetch<{ logoUrl?: string }>(base) });
  const { data: products, isLoading } = useListProducts(venueId, { query: { enabled: !!venueId, queryKey: getListProductsQueryKey(venueId) } });
  const { data: customers = [] } = useListCustomers(venueId, { query: { enabled: !!venueId, queryKey: getListCustomersQueryKey(venueId) } });
  const { data: rooms } = useListRooms(venueId, { query: { enabled: !!venueId, queryKey: getListRoomsQueryKey(venueId), refetchInterval: POLL } });
  const { data: tables } = useListTables(venueId, { query: { enabled: !!venueId, queryKey: getListTablesQueryKey(venueId), refetchInterval: POLL } });
  const { data: openOrders } = useListOpenOrders(venueId, { query: { enabled: !!venueId, refetchInterval: POLL, queryKey: getListOpenOrdersQueryKey(venueId) } });
  const { data: bookings } = useQuery({ queryKey: ["room-bookings", venueId], enabled: !!venueId, refetchInterval: POLL, queryFn: () => apiFetch<RoomBooking[]>(`${base}/room-bookings`).catch(() => []) });
  const qc = useQueryClient();
  const { toast } = useToast();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [allDiscount, setAllDiscount] = useState(0);
  const [showDiscount, setShowDiscount] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [showTables, setShowTables] = useState(false);
  const [table, setTable] = useState(NO_TABLE);
  // Tor ekranda uchtasidan bittasi ko'rinadi, keng ekranda menyu doim ochiq
  const [view, setView] = useState<"menu" | "cart" | "bills">("menu");
  const searchRef = useRef<HTMLInputElement>(null);

  const available = useMemo(() => (products ?? []).filter((p) => p.isAvailable), [products]);
  const categories = useMemo(() => [...new Set(available.map((p) => p.category).filter(Boolean))], [available]);
  const q = search.trim().toLowerCase();
  const shown = available.filter((p) => (!category || p.category === category) && (!q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)));

  // Narx boshqa joyda o'zgarsa, savatdagi taom ham yangilanadi
  useEffect(() => {
    if (products) setCart((prev) => prev.map((c) => ({ ...c, product: products.find((p) => p.id === c.product.id) ?? c.product })));
  }, [products]);

  // Umumiy va taomning o'z chegirmasi birga; server foizni 2 xonagacha saqlaydi
  const lines = cart.map((c) => ({ ...c, discount: roundTiyin(100 - ((100 - c.discount) * (100 - allDiscount)) / 100) }));
  const subtotal = roundTiyin(Number(exactSum(cart.map((c) => [c.quantity, c.product.price]))));
  const dishes = Number(exactSum(lines.map(itemTotal)));
  const discount = roundTiyin(subtotal - dishes);
  // Stolga yozilgan sotuvga xizmat haqi qo'shiladi (Sozlamalar)
  const servicePct = table.tableId ? settings?.servicePercent ?? 0 : 0;
  const service = roundTiyin((dishes * servicePct) / 100);
  const total = roundTiyin(dishes + service);
  const count = cartCount(cart);
  const pay = usePayment(total);
  const mayDiscount = user?.role !== "kassir" || !!settings?.kassirGiveDiscount;

  const openBills = useMemo(() => bills(openOrders ?? []).sort((a, b) => Number(b.closed) - Number(a.closed)), [openOrders]);
  const viewed = openBills.find((b) => b.key === viewing);

  const refreshBills = () => {
    qc.invalidateQueries({ queryKey: getListRoomsQueryKey(venueId) });
    qc.invalidateQueries({ queryKey: getListTablesQueryKey(venueId) });
    qc.invalidateQueries({ queryKey: getListOpenOrdersQueryKey(venueId) });
  };

  const selectTable = (sel: TableSelection) => {
    const bill = sel.tableId ? openBills.find((b) => b.orders[0].tableId === sel.tableId) : undefined;
    const now = new Date();
    const booked = sel.tableId && !bill && bookings?.find((b) => b.status === "active" && b.tableId === sel.tableId && new Date(b.startAt) <= now && now <= new Date(b.endAt));
    if (booked) {
      toast({ title: tr("Bu stol bron qilingan ({0})", booked.customerName), variant: "destructive" });
      return;
    }
    setTable(sel);
    setShowTables(false);
    if (bill) setViewing(bill.key);
  };

  // Tortiladigan taom savatga og'irliksiz tushadi, kassir tarozidagi vaznni yozadi
  const add = (product: Product) => {
    if (product.isScale) setView("cart");
    setCart((prev) => prev.some((c) => c.product.id === product.id)
      ? prev.map((c) => (c.product.id === product.id && !product.isScale ? { ...c, quantity: c.quantity + 1 } : c))
      : [...prev, { product, quantity: product.isScale ? 0 : 1, discount: 0 }]);
  };
  const change = (id: number, patch: Partial<CartItem>) => setCart((prev) => prev.map((c) => (c.product.id === id ? { ...c, ...patch } : c)));
  const remove = (id: number) => setCart((prev) => prev.filter((c) => c.product.id !== id));
  /** Shtrix-kod skaneri kodni yozib Enter bosadi; qo'lda qidirilganda yagona topilgan taom qo'shiladi. */
  const enter = () => {
    const found = findByScan(available, search) ?? (shown.length === 1 ? shown[0] : undefined);
    if (!search.trim()) return;
    if (!found) return void toast({ title: tr("Mahsulot topilmadi"), variant: "destructive" });
    add(found);
    setSearch("");
  };
  const clearCart = () => { setCart([]); setNote(""); setAllDiscount(0); setShowDiscount(false); setTable(NO_TABLE); pay.reset(); };

  /** Qarz egasi: tanlangan mijoz, shu raqamli mijoz yoki yangisi. */
  const customerFor = async (p: Payment): Promise<{ id: number; name: string } | null> => {
    if (p.debt <= 0) return null;
    const name = p.form.name.trim(), phone = localPhone(p.form.phone);
    const known = customers.find((c) => (p.form.customerId ? c.id === p.form.customerId : phone ? localPhone(c.phone) === phone : c.name === name));
    if (known) return known;
    const made = await apiFetch<{ id: number; name: string }>(`${base}/customers`, { method: "POST", body: JSON.stringify({ name, phone: p.form.phone || null }) });
    p.set({ customerId: made.id }); // to'lov o'tmasa, mijoz ikkinchi marta yozilmasin
    qc.invalidateQueries({ queryKey: getListCustomersQueryKey(venueId) });
    return made;
  };

  /** Savatdagi sotuv yoki ochiq hisob to'lovi. Muvaffaqiyatli bo'lsa chek chiqadi. */
  const sell = async (p: Payment, path: string, body: object, sale: Pick<ReceiptData, "items" | "subtotal" | "discount" | "service" | "total" | "place">) => {
    setBusy(true);
    try {
      const customer = await customerFor(p);
      const split = { cash: roundTiyin(p.cash - p.change), card: p.card, transfer: p.transfer, debt: p.debt };
      const paymentType = p.debt > 0 ? "debt" : (["cash", "card", "transfer"] as const).reduce((a, b) => (split[b] > split[a] ? b : a));
      // Summa doim yuboriladi: ekrandagi hisob eskirgan bo'lsa, server to'lovni qabul qilmaydi
      const order = await apiFetch<{ id: number }>(`${base}/${path}`, { method: "POST", body: JSON.stringify({ ...body, paymentType, paymentSplit: split, customerId: customer?.id ?? null }) });
      setReceipt({ ...sale, orderId: order.id, split, paid: p.paid, change: p.change, customerName: customer?.name, date: new Date() });
      return true;
    } catch (e) {
      toast({ title: tr("Xato"), description: (e as Error).message, variant: "destructive" });
      return false;
    } finally {
      setBusy(false);
      refreshBills();
      qc.invalidateQueries({ queryKey: getListProductsQueryKey(venueId) });
      qc.invalidateQueries({ queryKey: getListCustomersQueryKey(venueId) });
    }
  };

  const items = lines.map((c) => ({ productId: c.product.id, quantity: c.quantity, discountPct: c.discount }));
  const checkout = async () => {
    const done = await sell(pay, "orders", { ...table, items, notes: note.trim() || null },
      { items: lines.map((c) => ({ name: c.product.name, quantity: c.quantity, price: c.product.price, discount: c.discount, total: itemTotal(c) })), subtotal, discount, service, total, place: tableText(table) });
    if (done) { clearCart(); setView("menu"); }
  };

  /** Savatdagi taomlar oshxonaga: stol tanlangan bo'lsa uning hisobiga, bo'lmasa alohida hisobga yoziladi */
  const cook = async () => {
    setBusy(true);
    try {
      await apiFetch(`${base}/open-orders`, { method: "POST", body: JSON.stringify({ ...table, notes: note.trim() || null, sendToKitchen: true, items }) });
      toast({ title: tr("Oshxonaga yuborildi"), description: tr("Hisobi ochiq hisoblar ro'yxatida turadi") });
      clearCart();
      setView("menu");
    } catch (e) {
      toast({ title: tr("Xato"), description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
      refreshBills();
    }
  };

  const unweighed = cart.find((c) => !c.quantity);
  const blocker = !cart.length ? tr("Savat bo'sh") : unweighed ? tr("{0}: og'irligini yozing", unweighed.product.name) : pay.problem;
  if (isLoading) return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" /></div>;

  return (
    <div className={POS_PAGE}>
      <PosTabs className="mx-3 mt-3 flex lg:hidden" value={view} onChange={setView} tabs={[
        { key: "menu", label: tr("Taomlar") }, { key: "cart", label: tr("Savat"), badge: count }, { key: "bills", label: tr("Hisoblar"), badge: openBills.length },
      ]} />
      <div className="flex min-h-0 flex-1 gap-4 p-3 lg:p-4">
        {/* Chapda: menyu */}
        <div className={`min-w-0 flex-1 flex-col gap-3 ${view === "menu" ? "flex" : "hidden lg:flex"}`}>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-52 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") enter(); }} placeholder={tr("Taom nomi yoki shtrix-kodi...")} aria-label={tr("Taom nomi yoki shtrix-kodi...")} className="h-10 px-10" autoComplete="off" />
              {search && <button type="button" aria-label={tr("Tozalash")} onClick={() => { setSearch(""); searchRef.current?.focus(); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
            </div>
            <Button variant={table.tableId ? "default" : "outline"} className="h-10" onClick={() => setShowTables(true)}>
              <Table2 className="h-4 w-4" />{tableText(table) || tr("Stol tanlash")}
            </Button>
            {table.tableId && <Button variant="outline" size="icon" className="h-10 w-10" aria-label={tr("Stol tanlovini tozalash")} onClick={() => setTable(NO_TABLE)}><X className="h-4 w-4" /></Button>}
          </div>
          <PosCategories items={categories} value={category} cafe all={tr("Barchasi")} onChange={setCategory} />
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            {shown.length === 0 ? <div className="py-12 text-center text-muted-foreground">{available.length ? tr("Mahsulot topilmadi") : tr("Menyu bo'sh. Avval Mahsulotlar sahifasida qo'shing")}</div> : (
              <div className={POS_GRID}>
                {shown.map((p) => <PosCard key={p.id} cafe product={p} count={cartBadge(cart.find((c) => c.product.id === p.id))} onClick={() => add(p)}>{p.isScale && <span className="block text-xs text-muted-foreground">⚖ 1 {trv(p.unit)}</span>}</PosCard>)}
              </div>
            )}
          </div>
        </div>

        {/* O'ngda: savat va to'lov yoki ochiq hisoblar */}
        <Card className={`w-full min-w-0 shrink-0 flex-col lg:w-[400px] ${view === "menu" ? "hidden lg:flex" : "flex"}`}>
          <PosTabs className="m-3 mb-0 hidden lg:flex" value={view === "bills" ? "bills" : "cart"} onChange={setView} tabs={[
            { key: "cart", label: tr("Savat"), badge: count }, { key: "bills", label: tr("Ochiq hisoblar"), badge: openBills.length },
          ]} />
          {view === "bills" ? (
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
              {openBills.length === 0 && <p className="py-12 text-center text-sm text-muted-foreground">{tr("Ochiq hisob yo'q")}</p>}
              {openBills.map((b) => (
                <button key={b.key} type="button" onClick={() => setViewing(b.key)}
                  className={`w-full space-y-1 rounded-xl border p-3 text-left transition-colors hover:bg-accent ${b.closed ? "border-primary bg-primary/5" : "border-border bg-muted/50"}`}>
                  <span className="flex items-start justify-between gap-2 text-sm">
                    <span className="font-semibold text-foreground">{place(b.orders[0])}</span>
                    <span className="whitespace-nowrap font-bold text-foreground">{formatMoney(b.total)}</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{b.orders.flatMap((o) => o.items).map((i) => `${fmt(i.quantity)}× ${i.productName}`).join(", ")}</span>
                  <span className="flex items-center justify-between text-xs">
                    <span className="truncate text-muted-foreground">{b.orders[0].waiterName ?? b.orders[0].notes ?? tr("Kassa")}</span>
                    <span className={b.closed ? "font-semibold text-primary" : "text-amber-600"}>{b.closed ? tr("To'lov kutmoqda") : tr("Zalda ochiq")}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
              {cart.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{tableText(table) || tr("Stolsiz sotuv")}</span>
                  <span className="flex shrink-0">
                    {mayDiscount && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowDiscount(!showDiscount)}><Percent className="mr-1 h-3 w-3" />{" "}{tr("Chegirma")}</Button>}
                    <Button size="sm" variant="ghost" className="h-7 text-xs text-red-500" onClick={clearCart}><Trash2 className="mr-1 h-3 w-3" />{" "}{tr("Tozalash")}</Button>
                  </span>
                </div>
              )}
              {showDiscount && cart.length > 0 && (
                <label className="flex items-center gap-2 rounded-lg bg-muted/50 p-2 text-xs text-muted-foreground">
                  {tr("Umumiy chegirma:")}
                  <Input type="number" min={0} max={100} value={allDiscount || ""} onChange={(e) => setAllDiscount(percent(e.target.value))} placeholder="0" className="h-7 w-20 text-xs" />%
                </label>
              )}
              <div className="min-h-24 flex-1 space-y-1.5 overflow-y-auto">
                {cart.length === 0 && <div className="py-12 text-center text-muted-foreground"><ShoppingCart className="mx-auto mb-2 h-10 w-10 opacity-30" />{tr("Mahsulot qo'shing")}</div>}
                {cart.map((c, i) => (
                  <div key={c.product.id} className="space-y-1 rounded-lg bg-muted/50 p-2">
                    <div className="flex items-center gap-2">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg"><ProductPhoto url={c.product.imageUrl} category={c.product.category} cafe /></div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-foreground" title={c.product.name}>{c.product.name}</div>
                        <div className="text-sm font-bold text-foreground">{formatMoney(itemTotal(lines[i]))}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        {c.product.isScale ? <WeightInput value={c.quantity} unit={c.product.unit} name={c.product.name} onChange={(quantity) => change(c.product.id, { quantity })} /> : <>
                        <Button size="icon" variant="outline" className="h-7 w-7" aria-label={tr("{0}: kamaytirish", c.product.name)} onClick={() => (c.quantity > 1 ? change(c.product.id, { quantity: c.quantity - 1 }) : remove(c.product.id))}><Minus className="h-3 w-3" /></Button>
                        <input type="number" min={1} value={c.quantity} aria-label={tr("Miqdori")} onChange={(e) => change(c.product.id, { quantity: Math.min(100_000, Math.max(1, parseInt(e.target.value) || 1)) })}
                          className="w-9 bg-transparent text-center text-sm font-bold text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
                        <Button size="icon" variant="outline" className="h-7 w-7" aria-label={tr("{0}: ko'paytirish", c.product.name)} onClick={() => add(c.product)}><Plus className="h-3 w-3" /></Button>
                        </>}
                        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-red-500" aria-label={tr("O'chirish")} onClick={() => remove(c.product.id)}><X className="h-3 w-3" /></Button>
                      </div>
                    </div>
                    {showDiscount ? (
                      <label className="flex items-center gap-1 pl-12 text-xs text-muted-foreground">
                        <Input type="number" min={0} max={100} value={c.discount || ""} aria-label={tr("Chegirma")} onChange={(e) => change(c.product.id, { discount: percent(e.target.value) })} placeholder="0" className="h-6 w-16 text-xs" />%
                      </label>
                    ) : lines[i].discount > 0 && <div className="pl-12 text-xs text-emerald-500">{tr("-{0}% chegirma", lines[i].discount)}</div>}
                  </div>
                ))}
              </div>
              {cart.length > 0 && (
                <>
                  <div className="flex gap-1.5">
                    <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} aria-label={tr("Izoh")} placeholder={tr("Izoh: mijoz ismi, tuzsiz...")} className="h-9 min-w-0 flex-1 text-sm" />
                    <Button variant="outline" className="h-9" disabled={busy || !!unweighed} onClick={cook}>{tr("👨‍🍳 Oshxonaga berish")}</Button>
                  </div>
                  <PaymentFields pay={pay} customers={customers} />
                </>
              )}
              <div className="space-y-2 border-t border-border pt-3">
                {discount > 0 && <div className="flex justify-between text-sm"><span className="text-muted-foreground">{tr("Chegirma:")}</span><span className="text-emerald-500">-{formatMoney(discount)}</span></div>}
                {service > 0 && <div className="flex justify-between text-sm"><span className="text-muted-foreground">{tr("Xizmat haqi {0}%:", formatNumber(servicePct))}</span><span className="text-foreground">{formatMoney(service)}</span></div>}
                <div className="flex items-center justify-between text-foreground"><span className="text-lg font-bold">{tr("Jami:")}</span><span className="text-2xl font-bold">{formatMoney(total)}</span></div>
                <Button variant="success" className="h-12 w-full text-lg" disabled={busy || !!blocker} onClick={checkout}>
                  <Receipt className="mr-2 h-5 w-5" />
                  {busy ? tr("Yuklanmoqda...") : blocker ?? (pay.debt > 0 ? tr("Sotish ({0} qarz)", formatMoney(pay.debt)) : tr("Sotish"))}
                </Button>
                {cart.length > 0 && <p className="text-center text-xs text-muted-foreground">{tr("\"Sotish\" pulini darrov oladi, sotuv oshxonaga ko'rinmaydi.")}</p>}
              </div>
            </div>
          )}
        </Card>
      </div>

      {viewed && !receipt && (
        <BillDialog
          key={viewed.key}
          bill={viewed}
          venueId={venueId}
          customers={customers}
          canCancel={user?.role === "admin" || !!settings?.kassirCancelReceipt}
          paying={busy}
          onPay={async (p, now, parts) => {
            const o = viewed.orders[0];
            const done = await sell(p, `open-orders/${o.id}/pay`, parts ? { parts } : o.tableId ? { tableId: o.tableId } : {},
              { items: now.lines.map((l) => ({ ...l, discount: 0 })), subtotal: roundTiyin(now.total - now.service), discount: 0, service: now.service, total: now.total, place: place(o) });
            if (done && !parts) setViewing(null); // hisobning qolgani bo'lsa, oyna ochiq qoladi
            return done;
          }}
          onAddDishes={viewed.orders[0].tableId ? () => {
            const o = viewed.orders[0];
            setTable({ roomId: o.roomId, roomName: o.roomName, tableId: o.tableId, tableNumber: o.tableNumber });
            setViewing(null);
            setView("menu");
          } : undefined}
          onChanged={refreshBills}
          onMoved={(id) => setViewing(`t${id}-${viewed.closed}`)}
          onClose={() => setViewing(null)}
        />
      )}
      {receipt && <ThermalReceipt data={receipt} venueName={user?.venueName ?? tr("Kafe")} logoUrl={venue?.logoUrl} cashier={user?.name || user?.phone || ""} onClose={() => setReceipt(null)} showQr={settings?.receiptQrEnabled ?? true} showLogo={settings?.receiptLogoEnabled ?? true} />}
      {showTables && (
        <TableSelectionPanel rooms={rooms ?? []} tables={tables ?? []} openOrders={openOrders ?? []} bookings={bookings ?? []} current={table} onSelect={selectTable} onCancel={() => setShowTables(false)} />
      )}
    </div>
  );
}

/* ── Table Selection Panel ────────────────────────────────── */
function TableSelectionPanel({
  rooms, tables, openOrders, bookings, current, onSelect, onCancel,
}: {
  rooms: Room[];
  tables: Table[];
  openOrders: ActiveOrder[];
  bookings: RoomBooking[];
  current: TableSelection;
  onSelect: (sel: TableSelection) => void;
  onCancel: () => void;
}) {
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(current.roomId);

  const now = new Date();
  const activeBookings = useMemo(() =>
    bookings.filter((b) => {
      if (b.status !== "active") return false;
      return new Date(b.startAt) <= now && now <= new Date(b.endAt);
    }),
    [bookings],
  );
  const bookingTableIds = useMemo(() => new Set(activeBookings.map((b) => b.tableId).filter((x): x is number => !!x)), [activeBookings]);
  const bookingRoomIds = useMemo(() => new Set(activeBookings.map((b) => b.roomId)), [activeBookings]);
  const bookingByRoom = useMemo(() => {
    const m = new Map<number, RoomBooking[]>();
    for (const b of activeBookings) {
      const arr = m.get(b.roomId) ?? [];
      arr.push(b);
      m.set(b.roomId, arr);
    }
    return m;
  }, [activeBookings]);

  const roomTables = useMemo(() => {
    // Stolda bir nechta buyurtma bo'lsa, hammasi birga ko'rsatiladi
    const orderByTable = new Map<number, { items: ActiveOrder["items"]; totalAmount: number }>();
    for (const o of openOrders) {
      if (o.tableId == null) continue;
      const prev = orderByTable.get(o.tableId);
      orderByTable.set(o.tableId, { items: [...(prev?.items ?? []), ...o.items], totalAmount: roundTiyin((prev?.totalAmount ?? 0) + o.totalAmount) });
    }
    return rooms
      .filter((r) => r.isActive)
      .map((room) => ({
        room,
        tables: tables
          .filter((t) => t.roomId === room.id && t.isActive)
          .map((t) => {
            const order = orderByTable.get(t.id);
            const isBooked = bookingTableIds.has(t.id) || (!t.roomId ? false : bookingRoomIds.has(t.roomId));
            const roomBookings = bookingByRoom.get(room.id) ?? [];
            return { ...t, order: order ?? null, isBooked, bookings: roomBookings };
          }),
      }));
  }, [rooms, tables, openOrders, bookingTableIds, bookingRoomIds, bookingByRoom]);

  const allFiltered = selectedRoomId
    ? roomTables.find((rt) => rt.room.id === selectedRoomId)?.tables ?? []
    : roomTables.flatMap((rt) => rt.tables);

  const occupiedCount = roomTables.reduce((s, rt) => s + rt.tables.filter((t) => t.order || t.isBooked).length, 0);
  const freeCount = roomTables.reduce((s, rt) => s + rt.tables.filter((t) => !t.order && !t.isBooked).length, 0);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end" onClick={onCancel}>
      <div
        className="bg-muted border-t border-border rounded-t-2xl shadow-2xl max-w-4xl mx-auto w-full max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        style={{ animation: "slideUp 0.25s ease-out" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Table2 className="h-5 w-5 text-primary" />
            <h3 className="text-lg font-bold text-foreground">{tr("Xona va Stol tanlash")}</h3>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />{tr("{0} bo'sh", freeCount)}</span>
              <span className="text-muted-foreground">·</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />{tr("{0} band", occupiedCount)}</span>
            </div>
            <button onClick={onCancel} className="text-muted-foreground hover:text-foreground p-1"><X className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Room sidebar */}
          {roomTables.length > 0 && (
            <div className="w-44 lg:w-52 border-r border-border overflow-y-auto py-2 shrink-0">
              <button
                onClick={() => setSelectedRoomId(null)}
                className={`w-full flex items-center gap-2 px-4 py-2.5 text-sm transition-colors text-left ${selectedRoomId === null ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
              >
                <Table2 className="h-4 w-4 shrink-0" />{tr("Barcha stollar")}
              </button>
    {roomTables.map(({ room, tables: rt }) => {
      const busy = rt.filter((t) => t.order || t.isBooked).length;
      return (
        <button
          key={room.id}
          onClick={() => setSelectedRoomId(room.id)}
          className={`w-full flex items-center gap-2 px-4 py-2.5 text-sm transition-colors text-left ${selectedRoomId === room.id ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}
        >
          <DoorOpen className="h-4 w-4 shrink-0" />
          <span className="truncate flex-1">{room.name}</span>
          <span className="text-xs opacity-80">{busy > 0 ? `${busy}/${rt.length}` : String(rt.length)}</span>
        </button>
      );
    })}
            </div>
          )}

          {/* Table grid */}
          <div className="flex-1 overflow-y-auto p-4">
            {allFiltered.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 text-muted-foreground">
                <Table2 className="h-8 w-8 mb-2 opacity-30" />
                <p className="text-sm">{tr("Stol topilmadi")}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {allFiltered.sort((a, b) => a.number - b.number).map((table) => {
                  const isSelected = current.tableId === table.id;
                  const isOccupied = !!table.order || table.isBooked;
                  const order = table.order;
                  const roomName = rooms.find((r) => r.id === table.roomId)?.name ?? null;
                  const tableBookings = table.isBooked ? (table as any).bookings ?? [] : [];
                  return (
                    <button
                      key={table.id}
                      onClick={() => onSelect({ roomId: table.roomId ?? null, roomName, tableId: table.id, tableNumber: table.number })}
                      className={`relative flex flex-col items-start p-3 rounded-xl border-2 transition-all text-left ${
                        isSelected
                          ? "border-primary bg-primary/20"
                          : isOccupied
                          ? "border-red-600/60 bg-red-500/10 hover:border-red-500"
                          : "border-border bg-muted hover:border-primary/50 hover:bg-accent"
                      }`}
                    >
                      {/* Top row: table number + status dot */}
                      <div className="flex items-center gap-2 w-full">
                        <span className={`text-lg font-bold ${isOccupied ? "text-red-400" : "text-foreground"}`}>#{table.number}</span>
                        <div className={`ml-auto w-2.5 h-2.5 rounded-full ${isOccupied ? "bg-red-500 animate-pulse" : "bg-emerald-500"}`} />
                      </div>

                      {table.name && <span className="text-xs text-muted-foreground mt-0.5">{table.name}</span>}

                      {/* Order details for occupied tables */}
                      {order && (
                        <div className="mt-2 w-full space-y-1">
                          <div className="text-xs text-red-400 font-medium flex items-center gap-1">
                            <ClipboardList className="h-3 w-3" />
                            {tr("Buyurtma")}
                          </div>
                          <div className="space-y-0.5">
                            {order.items.slice(0, 4).map((item) => (
                              <div key={item.id} className="flex items-center justify-between text-xs">
                                <span className="text-muted-foreground truncate mr-1">
                                  {item.productName}
                                </span>
                                <span className="text-foreground shrink-0">×{item.quantity}</span>
                              </div>
                            ))}
                            {order.items.length > 4 && (
                              <p className="text-xs text-muted-foreground">{tr("+ {0} ta mahsulot", order.items.length - 4)}</p>
                            )}
                          </div>
                          <div className="flex items-center justify-between pt-1 border-t border-red-500/40 mt-1">
                            <span className="text-xs text-muted-foreground">{tr("Jami:")}</span>
                            <span className="text-xs font-bold text-red-400">
                              {tr("{0} so'm", formatNumber(order.totalAmount))}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Booking info for tables with booking but no order */}
                      {!order && tableBookings.length > 0 && (
                        <div className="mt-2 w-full space-y-1">
                          <div className="text-xs text-yellow-400 font-medium flex items-center gap-1">
                            <DoorOpen className="h-3 w-3" />
                            {tr("Bron")}
                          </div>
                          {tableBookings.slice(0, 2).map((b: RoomBooking) => (
                            <div key={b.id} className="text-xs text-muted-foreground">
                              <span className="text-foreground font-medium">{b.customerName}</span>
                              {b.customerPhone && <span> · {b.customerPhone}</span>}
                            </div>
                          ))}
                          <div className="text-[10px] text-muted-foreground leading-tight">
                            {formatDateTime24(tableBookings[0].startAt)} - {formatDateTime24(tableBookings[0].endAt)}
                          </div>
                          <div className="text-[9px] text-muted-foreground">
                            {tr("Bron qilingan: {0}", formatDateTime24(tableBookings[0].createdAt))}
                          </div>
                        </div>
                      )}

                      {!isOccupied && (
                        <span className="text-xs text-emerald-600 font-medium mt-1.5">{tr("Bo'sh")}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        {current.tableNumber && (
          <div className="px-5 py-3 border-t border-border shrink-0">
            <button
              onClick={() => onSelect({ roomId: null, roomName: null, tableId: null, tableNumber: null })}
              className="w-full py-2 text-sm text-muted-foreground hover:text-red-400 transition-colors"
            >
              {tr("Stol tanlovini bekor qilish")}
            </button>
          </div>
        )}
      </div>
      <style>{`@keyframes slideUp{from{transform:translateY(100%);opacity:0}to{transform:translateY(0);opacity:1}}`}</style>
    </div>
  );
}

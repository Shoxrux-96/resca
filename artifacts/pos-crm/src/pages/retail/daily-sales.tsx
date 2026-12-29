import { Money } from "@/components/money";
import { exactSum, formatMoney } from "@/lib/money";
import { useLive } from "@/lib/live";
import { useState, useEffect, useMemo, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useTablePagination, TablePagination } from "@/components/table-pagination";
import {
  ShoppingCart, Search, Printer, Eye, X, DollarSign, Users, TrendingUp, Receipt,
  CreditCard, Banknote, ArrowRightLeft, CalendarDays, Undo2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import DebtCollections from "./debt-collections";
import { ReturnDialog, leftToReturn } from "./return-dialog";
import { tr } from "@/lib/i18n";

const fmt = formatMoney;
function fmtQty(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(7).replace(/0+$/, "").replace(/\.$/, "");
}



interface SaleItem {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  total: number;
  returnedQuantity: number;
  returnedAmount: number;
}

interface Sale {
  id: number;
  venueId: number;
  cashierId: number | null;
  cashierName: string | null;
  customerId: number | null;
  customerName: string | null;
  totalAmount: number;
  discountAmount: number;
  promoCode: string | null;
  paymentType: string;
  status: string;
  cashAmount: number;
  cardAmount: number;
  transferAmount: number;
  debtAmount: number;
  debtCustomerName: string | null;
  debtCustomerPhone: string | null;
  notes: string | null;
  items: SaleItem[];
  returnOf: number | null;  // vozvrat cheki bo'lsa, asl savdo; summalari manfiy
  createdAt: string;
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: tr("Naqd"),
  card: tr("Karta"),
  transfer: tr("O'tkazma"),
  mixed: tr("Aralash"),
  debt: tr("Qarz"),
};

const PAYMENT_ICONS: Record<string, typeof Banknote> = {
  cash: Banknote,
  card: CreditCard,
  transfer: ArrowRightLeft,
  debt: DollarSign,
};

function formatCheckNum(id: number): string {
  const L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return L[id % 26] + L[Math.floor(id / 26) % 26] + String(id % 100000).padStart(5, "0");
}

export default function DailySalesPage() {
  const { user } = useAuth();
  const venueId = user?.venueId;
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cashierFilter, setCashierFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [tab, setTab] = useState<"sales" | "debts">("sales");
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptWidth, setReceiptWidth] = useState(() => localStorage.getItem("receipt_width") || "80mm");
  const [venueInfo, setVenueInfo] = useState<{ name: string; logoUrl: string | null; address: string | null }>({ name: "", logoUrl: null, address: null });
  const [returning, setReturning] = useState<Sale | null>(null);
  const [reload, setReload] = useState(0);
  const receiptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!venueId) return;
    apiFetch<{ name: string; logoUrl: string | null; address: string | null }>(`/api/venues/${venueId}`)
      .then(v => setVenueInfo({ name: v.name, logoUrl: v.logoUrl, address: v.address }))
      .catch(() => {});
  }, [venueId]);

  const live = useLive();
  useEffect(() => { setLoading(true); }, [venueId, selectedDate]);

  useEffect(() => {
    if (!venueId) return;
    apiFetch<Sale[]>(`/api/venues/${venueId}/retail/sales?day=${selectedDate}`)
      .then(setSales)
      .catch(() => setSales([]))
      .finally(() => setLoading(false));
  }, [venueId, selectedDate, live, reload]);

  const stats = useMemo(() => {
    const returns = sales.filter(s => s.returnOf);
    const totalSales = sales.length - returns.length;
    const totalReturned = exactSum(returns.map(s => [s.totalAmount, -1]));
    const totalRevenue = exactSum(sales.map(s => s.totalAmount));
    const totalDiscount = exactSum(sales.map(s => s.discountAmount));
    const cashiers = new Set(sales.map(s => s.cashierName).filter(Boolean));
    const cashierStats = [...cashiers].map(name => ({
      name: name!,
      count: sales.filter(s => s.cashierName === name).length,
      total: sales.filter(s => s.cashierName === name).reduce((sum, s) => sum + s.totalAmount, 0),
    }));
    return { totalSales, returnsCount: returns.length, totalReturned, totalRevenue, totalDiscount, cashierStats };
  }, [sales]);

  const cashierNames = useMemo(() => [...new Set(sales.map(s => s.cashierName).filter(Boolean) as string[])], [sales]);
  const customerNames = useMemo(() => [...new Set(sales.map(s => s.customerName).filter(Boolean) as string[])], [sales]);

  const filtered = useMemo(() => {
    let list = sales;
    if (cashierFilter) list = list.filter(s => s.cashierName === cashierFilter);
    if (customerFilter) list = list.filter(s => s.customerName === customerFilter);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(s =>
        (s.cashierName && s.cashierName.toLowerCase().includes(q)) ||
        (s.customerName && s.customerName.toLowerCase().includes(q)) ||
        s.items.some(i => i.productName.toLowerCase().includes(q)) ||
        s.id.toString().includes(q)
      );
    }
    return list;
  }, [sales, search, cashierFilter, customerFilter]);

  const { paginated, resetPage, ...pag } = useTablePagination(filtered);

  const handlePrint = (sale: Sale) => {
    setReceiptSale(sale);
    setTimeout(() => {
      const content = receiptRef.current;
      if (!content) return;
      const printWindow = window.open("", "_blank", "width=400,height=600");
      if (!printWindow) return;
      const w = receiptWidth;
      const fs = w === "58mm" || w === "57mm" ? "9px" : "11px";
      printWindow.document.write(`<html><head><title>${tr("Chek")} ${formatCheckNum(sale.id)}</title>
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
.text-gray-500, .text-muted-foreground { color: #666; }
.mb-1, .mb-3 { margin-bottom: 2mm; }
.my-2 { margin: 1.5mm 0; }
.mx-auto { margin-left: auto; margin-right: auto; }
.space-y-1 > * + * { margin-top: 1mm; }
.pt-1 { padding-top: 1mm; }
p { margin: 0; }
.font-medium { font-weight: 600; }
.text-base { font-size: 12px; }
.text-orange-500 { color: #f97316; }
</style></head><body>${content.innerHTML}
<script>window.onload=function(){window.print();window.close();}</script></body></html>`);
      printWindow.document.close();
    }, 100);
  };

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShoppingCart className="h-6 w-6" />{" "}{tr("Kunlik sotuvlar")}
        </h1>
        <div className="flex items-center gap-2">
          {tab === "sales" && <>
          <Printer className="h-4 w-4 text-muted-foreground" />
          <select
            value={receiptWidth}
            onChange={e => { setReceiptWidth(e.target.value); localStorage.setItem("receipt_width", e.target.value); }}
            className="h-9 rounded-md border border-input bg-input text-foreground px-2 text-sm"
          >
            <option value="57mm">{tr("57mm")}</option>
            <option value="58mm">{tr("58mm")}</option>
            <option value="76mm">{tr("76mm")}</option>
            <option value="80mm">{tr("80mm")}</option>
          </select>
          </>}
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
          <input
            type="date"
            value={selectedDate}
            onChange={e => setSelectedDate(e.target.value)}
            className="h-9 rounded-md border border-input bg-input text-foreground px-3 text-sm"
          />
        </div>
      </div>

      <div className="flex gap-1 border-b" role="tablist">
        {([["sales", tr("Sotuvlar")], ["debts", tr("Qarz undiruvi")]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 -mb-px border-b-2 text-sm font-medium ${tab === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "debts" ? (venueId && <DebtCollections venueId={venueId} day={selectedDate} />) : loading ? (
        <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>
      ) : <>
      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Receipt className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Jami sotuvlar")}</p>
              <p className="text-xl font-bold">{stats.totalSales}</p>
              {stats.returnsCount > 0 && <p className="text-xs text-muted-foreground">{tr("va {0} ta vozvrat", stats.returnsCount)}</p>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center">
              <TrendingUp className="h-5 w-5 text-green-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Jami tushum")}</p>
              <Money value={stats.totalRevenue} />
              {stats.returnsCount > 0 && <p className="text-xs text-muted-foreground">{tr("Vozvrat ayirilgan: {0}", fmt(stats.totalReturned))}</p>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
              <DollarSign className="h-5 w-5 text-amber-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Jami chegirma")}</p>
              <Money value={stats.totalDiscount} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
              <Users className="h-5 w-5 text-purple-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Kassirlar")}</p>
              <p className="text-xl font-bold">{stats.cashierStats.length}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search + Cashier filter */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={tr("Mijoz yoki mahsulot nomi...")}
            value={search}
            onChange={e => { setSearch(e.target.value); resetPage(); }}
            className="pl-10"
          />
        </div>
        <select
          value={cashierFilter}
          onChange={e => { setCashierFilter(e.target.value); resetPage(); }}
          className="h-9 rounded-md border border-input bg-input text-foreground px-3 text-sm min-w-[150px]"
        >
          <option value="">{tr("Barcha kassirlar")}</option>
          {cashierNames.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        {customerNames.length > 0 && (
          <select
            value={customerFilter}
            onChange={e => { setCustomerFilter(e.target.value); resetPage(); }}
            className="h-9 rounded-md border border-input bg-input text-foreground px-3 text-sm min-w-[150px]"
          >
            <option value="">{tr("Barcha mijozlar")}</option>
            {customerNames.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
      </div>

      {/* Sales table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium">{tr("Chek")}</th>
                  <th className="text-left p-3 font-medium">{tr("Vaqti")}</th>
                  <th className="text-left p-3 font-medium">{tr("Kassir")}</th>
                  <th className="text-left p-3 font-medium">{tr("Mahsulotlar")}</th>
                  <th className="text-left p-3 font-medium">{tr("Mijoz")}</th>
                  <th className="text-right p-3 font-medium">{tr("Summa")}</th>
                  <th className="text-right p-3 font-medium">{tr("Chegirma")}</th>
                  <th className="text-center p-3 font-medium">{tr("To'lov")}</th>
                  <th className="text-center p-3 font-medium">{tr("Amallar")}</th>
                </tr>
              </thead>
              <tbody>
                {paginated.length === 0 ? (
                  <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">{tr("Sotuvlar topilmadi")}</td></tr>
                ) : paginated.map(sale => {
                  const PayIcon = PAYMENT_ICONS[sale.paymentType] || Banknote;
                  return (
                    <tr key={sale.id} className="border-b hover:bg-muted/30">
                      <td className="p-3 font-mono font-bold">
                        {formatCheckNum(sale.id)}
                        {sale.returnOf && <div className="font-sans text-xs font-medium text-red-500">{tr("Vozvrat: {0}", formatCheckNum(sale.returnOf))}</div>}
                        {!sale.returnOf && sale.items.some(i => i.returnedQuantity > 0) && (
                          <div className="font-sans text-xs font-medium text-red-500">{sale.items.some(i => leftToReturn(i) > 0) ? tr("Qisman qaytgan") : tr("Qaytarilgan")}</div>
                        )}
                      </td>
                      <td className="p-3 text-xs whitespace-nowrap">
                        {new Date(sale.createdAt).toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="p-3">
                        <span className="font-medium">{sale.cashierName || "—"}</span>
                      </td>
                      <td className="p-3">
                        <div className="max-w-[200px]">
                          {sale.items.slice(0, 2).map((item, idx) => (
                            <div key={idx} className="text-xs">
                              {item.productName} × {fmtQty(item.quantity)}
                            </div>
                          ))}
                          {sale.items.length > 2 && (
                            <span className="text-xs text-muted-foreground">{tr("+{0} ta", sale.items.length - 2)}</span>
                          )}
                          {sale.returnOf && sale.notes && <div className="text-xs text-muted-foreground">{tr("Sababi: {0}", sale.notes)}</div>}
                        </div>
                      </td>
                      <td className="p-3 text-xs">{sale.customerName || "—"}</td>
                      <td className="p-3 text-right font-bold">{fmt(sale.totalAmount)}</td>
                      <td className="p-3 text-right">
                        {sale.discountAmount > 0 ? (
                          <span className="text-amber-500 font-medium">-{fmt(sale.discountAmount)}</span>
                        ) : "—"}
                      </td>
                      <td className="p-3">
                        <div className="space-y-0.5">
                          <Badge variant="outline" className="text-xs gap-1">
                            <PayIcon className="h-3 w-3" />
                            {PAYMENT_LABELS[sale.paymentType] || sale.paymentType}
                          </Badge>
                          {(sale.cashAmount > 0 || sale.cardAmount > 0 || sale.transferAmount > 0) && sale.paymentType === "mixed" && (
                            <div className="text-[10px] text-muted-foreground leading-tight">
                              {sale.cashAmount > 0 && <div>{tr("Naqd: {0}", fmt(sale.cashAmount))}</div>}
                              {sale.cardAmount > 0 && <div>{tr("Karta: {0}", fmt(sale.cardAmount))}</div>}
                              {sale.transferAmount > 0 && <div>{tr("O'tkazma: {0}", fmt(sale.transferAmount))}</div>}
                            </div>
                          )}
                          {sale.returnOf && sale.debtAmount < 0 && sale.paymentType !== "debt" && (
                            <div className="text-[10px] text-muted-foreground">{tr("Qarzidan: {0}", fmt(-sale.debtAmount))}</div>
                          )}
                          {sale.debtAmount > 0 && (
                            <div className="text-[10px] text-red-500 font-medium">
                              {tr("Qarz: {0}", fmt(sale.debtAmount))}
                              {sale.debtCustomerName && <span className="text-muted-foreground"> ({sale.debtCustomerName})</span>}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {!sale.returnOf && sale.items.some(i => leftToReturn(i) > 0) && (
                            <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setReturning(sale)} title={tr("Vozvrat")} aria-label={tr("Vozvrat")}>
                              <Undo2 className="h-4 w-4" />
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setReceiptSale(sale)} title={tr("Ko'rish")}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => handlePrint(sale)} title={tr("Chop etish")}>
                            <Printer className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {filtered.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 bg-muted/30">
                    <td className="p-3 font-bold" colSpan={5}>{tr("Jami:")}</td>
                    <td className="p-3 text-right font-bold text-lg">{fmt(exactSum(filtered.map(s => s.totalAmount)))}</td>
                    <td className="p-3 text-right font-medium text-amber-500">
                      {filtered.reduce((s, sale) => s + sale.discountAmount, 0) > 0
                        ? `-${fmt(exactSum(filtered.map(s => s.discountAmount)))}`
                        : "—"}
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <TablePagination {...pag} />
        </CardContent>
      </Card>

      </>}

      {returning && (
        <ReturnDialog sale={returning} checkNumber={formatCheckNum(returning.id)} onClose={() => setReturning(null)}
          onDone={() => { setReturning(null); setReload(n => n + 1); }} />
      )}

      {/* Receipt modal */}
      {receiptSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setReceiptSale(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-[380px] max-h-[90vh] overflow-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b">
              <h3 className="font-bold">{receiptSale.returnOf ? tr("Vozvrat cheki") : tr("Sotuv cheki")} {formatCheckNum(receiptSale.id)}</h3>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => handlePrint(receiptSale)}>
                  <Printer className="h-4 w-4 mr-1" />{" "}{tr("Chop etish")}
                </Button>
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setReceiptSale(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="p-4" ref={receiptRef}>
              <div className="text-center mb-3">
                {venueInfo.logoUrl && <img src={venueInfo.logoUrl} alt="logo" className="mx-auto max-w-[120px] max-h-[60px] mb-1" />}
                <p className="font-bold text-lg">{venueInfo.name || tr("Do'kon")}</p>
                {venueInfo.address && <p className="text-[10px] text-muted-foreground">{venueInfo.address}</p>}
                <p className="text-xs text-muted-foreground">{receiptSale.returnOf ? tr("Vozvrat cheki (asl chek {0})", formatCheckNum(receiptSale.returnOf)) : tr("Sotuv cheki")}</p>
              </div>
              <div className="border-t border-dashed my-2" />
              <div className="text-xs space-y-1">
                <div className="flex justify-between"><span>{tr("Chek №:")}</span><span className="font-bold">{formatCheckNum(receiptSale.id)}</span></div>
                <div className="flex justify-between"><span>{tr("Sana:")}</span><span>{new Date(receiptSale.createdAt).toLocaleDateString("uz-UZ")}</span></div>
                <div className="flex justify-between"><span>{tr("Vaqt:")}</span><span>{new Date(receiptSale.createdAt).toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" })}</span></div>
                <div className="flex justify-between"><span>{tr("Kassir:")}</span><span className="font-medium">{receiptSale.cashierName || "—"}</span></div>
                {receiptSale.customerName && <div className="flex justify-between"><span>{tr("Mijoz:")}</span><span>{receiptSale.customerName}</span></div>}
              </div>
              <div className="border-t border-dashed my-2" />
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-1">{tr("Mahsulot")}</th>
                    <th className="text-center py-1">{tr("Soni")}</th>
                    <th className="text-right py-1">{tr("Narxi")}</th>
                    <th className="text-right py-1">{tr("Summa")}</th>
                  </tr>
                </thead>
                <tbody>
                  {receiptSale.items.map((item, idx) => (
                    <tr key={idx} className="border-b border-dashed">
                      <td className="py-1">{item.productName}</td>
                      <td className="text-center py-1">{fmtQty(item.quantity)}</td>
                      <td className="text-right py-1">{fmt(item.unitPrice)}</td>
                      <td className="text-right py-1 font-medium">{fmt(item.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-dashed my-2" />
              <div className="text-xs space-y-1">
                <div className="flex justify-between"><span>{tr("Mahsulotlar soni:")}</span><span>{tr("{0} ta ({1})", receiptSale.items.length, fmtQty(receiptSale.items.reduce((s, i) => s + i.quantity, 0)))}</span></div>
                {receiptSale.discountAmount > 0 && (
                  <div className="flex justify-between text-orange-500"><span>{tr("Chegirma:")}</span><span>-{fmt(receiptSale.discountAmount)}</span></div>
                )}
                {receiptSale.promoCode && (
                  <div className="flex justify-between"><span>{tr("Promo kod:")}</span><span className="font-medium">{receiptSale.promoCode}</span></div>
                )}
                <div className="flex justify-between font-bold text-base pt-1 border-t">
                  <span>{tr("JAMI:")}</span>
                  <span>{fmt(receiptSale.totalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{tr("To'lov turi:")}</span>
                  <span>{PAYMENT_LABELS[receiptSale.paymentType] || receiptSale.paymentType}</span>
                </div>
              </div>
              <div className="border-t border-dashed my-2" />
              <p className="text-center text-xs text-muted-foreground">{receiptSale.returnOf ? tr("Sababi: {0}", receiptSale.notes ?? "—") : tr("Xaridingiz uchun rahmat!")}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

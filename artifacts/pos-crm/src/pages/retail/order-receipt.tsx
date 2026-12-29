import { formatMoney, formatNumber } from "@/lib/money";
import { tr, trv } from "@/lib/i18n";

export type Order = {
  id: number; name: string; phone: string | null; address: string | null; latitude: number | null; longitude: number | null;
  isNew: boolean; deliveryType: string; notes: string | null; status: string; source: string; courierName: string | null; totalAmount: number; createdAt: string;
  items: { name: string; quantity: number; unit: string; price: number; total: number }[];
};

export const when = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Buyurtma cheki. */
export function Receipt({ order, shop }: { order: Omit<Order, "id" | "createdAt"> & { id?: number; createdAt?: string }; shop: string }) {
  const dashed = { borderTop: "1px dashed #888", margin: "5px 0" };
  const row = { display: "flex", justifyContent: "space-between", gap: 8 };
  // Uslublar shu yerda: chop etishda ham xuddi shu ko'rinish chiqadi
  return (
    <div style={{ background: "#fff", color: "#000", fontFamily: "'Courier New', monospace", fontSize: 13, lineHeight: 1.35, padding: 14, textAlign: "left" }}>
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 15 }}>{shop}</div>
      <div style={{ textAlign: "center" }}>{order.id ? tr("Buyurtma № {0}", order.id) : tr("Yangi buyurtma")}</div>
      {order.createdAt && <div style={{ textAlign: "center" }}>{when(order.createdAt)}</div>}
      <div style={dashed} />
      <div>{tr("Mijoz: {0}", order.name)}</div>
      <div>{tr("Tel: {0}", order.phone)}</div>
      <div>{order.deliveryType === "delivery" ? tr("Manzil: {0}", order.address || (order.id ? tr("lokatsiya bo'yicha") : "")) : tr("O'zi olib ketadi")}</div>
      {order.notes && <div>{tr("Izoh: {0}", order.notes)}</div>}
      <div style={dashed} />
      {order.items.map((i, k) => (
        <div key={k} style={{ marginBottom: 3 }}>
          <div style={{ overflowWrap: "anywhere" }}>{i.name}</div>
          <div style={row}><span>{formatNumber(i.quantity)} {trv(i.unit)} × {formatNumber(i.price)}</span><b style={{ whiteSpace: "nowrap" }}>{formatNumber(i.total)}</b></div>
        </div>
      ))}
      <div style={dashed} />
      <div style={{ ...row, fontWeight: 700 }}><span>{tr("JAMI")}</span><span style={{ whiteSpace: "nowrap" }}>{formatMoney(order.totalAmount)}</span></div>
    </div>
  );
}

export function printReceipt(node: HTMLElement) {
  const width = localStorage.getItem("receipt_width") || "80mm"; // kassa cheki bilan bir xil qog'oz
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${tr("Buyurtma cheki")}</title><style>@page{size:${width} auto;margin:0}body{margin:0;width:${width}}*{box-sizing:border-box}</style></head><body>${node.innerHTML}</body></html>`;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return;
    win.onafterprint = () => setTimeout(() => frame.remove(), 0);
    win.focus();
    win.print();
  };
  document.body.appendChild(frame);
}

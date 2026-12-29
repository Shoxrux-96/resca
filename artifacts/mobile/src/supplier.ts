// Ta'minotchi hisoboti (serverdagi SupplierReport bilan bir xil)
import { exactDivide } from "./money.ts";

export type SupplierStats = {
  sentCount: number; acceptedCount: number; pendingCount: number; rejectedCount: number; withdrawnCount: number;
  sent: string; accepted: string; pending: string; rejected: string; shops: number;
};
export type SupplierReport = {
  totals: SupplierStats; points: (SupplierStats & { date: string })[]; byShop: (SupplierStats & { venueId: number; name: string })[];
  products: { name: string; unit: string | null; quantity: string; total: string }[]; firstYear: number;
};
export const average = (s: SupplierStats) => (s.acceptedCount ? exactDivide(s.accepted, s.acceptedCount) : "0");
/** Do'kon javob berganlaridan nechtasi qabul qilingan; javob bo'lmasa null. */
export const acceptRate = (s: SupplierStats) => {
  const answered = s.acceptedCount + s.rejectedCount;
  return answered ? Math.round((s.acceptedCount / answered) * 1000) / 10 : null;
};

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { exactSum } from "@/lib/money";
import { tr } from "@/lib/i18n";

export type Delivery = { id: number; name: string; address: string | null; totalAmount: number; paymentType: string; at: string };
export type Added = { productId: number; name: string; unit: string; quantity: number; isNew: boolean; at: string };
export type MyWork = { deliveries: Delivery[]; added: Added[] };

export const PAY: Record<string, string> = { cash: tr("Naqd"), card: tr("Karta"), transfer: tr("O'tkazma") };
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Hodimning o'zi topshirgan buyurtmalari va o'zi qo'shgan mahsulotlari. */
export function useMyWork(start: string, end: string) {
  const live = useLive();
  const [data, setData] = useState<MyWork | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { setData(null); }, [start, end]);
  useEffect(() => {
    let active = true;
    apiFetch<MyWork>(`/api/retail/my-work?start=${start}&end=${end}`)
      .then(d => { if (active) { setData(d); setError(""); } })
      .catch((e: Error) => { if (active) setError(e.message || tr("Ma'lumotni yuklab bo'lmadi")); });
    return () => { active = false; };
  }, [start, end, live]);
  return { data, error };
}

export const deliverySums = (list: Delivery[]) => ({
  total: exactSum(list.map(d => d.totalAmount)),
  cash: exactSum(list.filter(d => d.paymentType === "cash").map(d => d.totalAmount)),
  bank: exactSum(list.filter(d => d.paymentType !== "cash").map(d => d.totalAmount)),
});

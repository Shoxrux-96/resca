import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useLive } from "@/lib/live";
import { exactDivide } from "@/lib/money";
import { tr } from "@/lib/i18n";

export type Stats = {
  sentCount: number; acceptedCount: number; pendingCount: number; rejectedCount: number; withdrawnCount: number;
  sent: string; accepted: string; pending: string; rejected: string; shops: number;
};
export type Report = {
  totals: Stats; points: (Stats & { date: string })[]; byShop: (Stats & { venueId: number; name: string })[];
  products: { name: string; unit: string | null; quantity: string; total: string }[]; firstYear: number;
};

export const average = (s: Stats) => (s.acceptedCount ? exactDivide(s.accepted, s.acceptedCount) : "0");
/** Do'kon javob berganlaridan nechtasi qabul qilingan; javob bo'lmasa null. */
export const acceptRate = (s: Stats) => {
  const answered = s.acceptedCount + s.rejectedCount;
  return answered ? Math.round((s.acceptedCount / answered) * 1000) / 10 : null;
};

export function useReport(year: number, month?: number, venueId?: number) {
  const live = useLive();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stale = false;
    const query = new URLSearchParams({ year: String(year), ...(month && { month: String(month) }), ...(venueId && { venueId: String(venueId) }) });
    apiFetch<Report>(`/api/supplier/report?${query}`)
      .then(r => { if (!stale) { setReport(r); setError(""); } })
      .catch((err: Error) => { if (!stale) setError(err.message || tr("Hisobot yuklanmadi")); });
    return () => { stale = true; };
  }, [year, month, venueId, live]);
  return { report, error };
}

export const selectClass = "h-9 rounded-md border border-input bg-input px-2 text-sm text-foreground";

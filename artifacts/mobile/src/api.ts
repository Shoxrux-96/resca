import * as SecureStore from "expo-secure-store";
import { lang, tr } from "./i18n";

export const DEFAULT_SERVER = process.env.EXPO_PUBLIC_API_URL ?? "";

export type User = {
  id: number;
  name: string | null;
  role: string;
  venueId: number | null;
  venueName: string | null;
  language?: string | null;
  phone?: string | null;
  createdAt?: string;
};
export type Product = {
  id: number;
  name: string;
  price: number;
  category: string;
  barcode: string | null;
  stock: number | null;
  unit: string;
  costPrice?: number | null;
  lastCostPrice?: number | null;
  stockCost?: number | null;
  stockCostExact?: string | null;
  packUnit?: string | null;
  packSize?: number | null;
  packPrice?: number | null;
  isAvailable?: boolean;
  expiryDate?: string | null;
  isScale?: boolean;
  manufacturer?: string | null;
  country?: string | null;
  productionDate?: string | null;
  lotNumber?: string | null;
  description?: string | null;
  imageUrl?: string | null;
};
export type Session = { server: string; token: string; user: User };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function request<T>(server: string, path: string, token?: string, body?: unknown, opts: { method?: string; key?: string } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(server.replace(/\/+$/, "") + path, {
      method: opts.method ?? (body ? "POST" : "GET"),
      headers: {
        "Content-Type": "application/json",
        "X-Lang": lang,
        // Aloqa uzilib qayta yuborilsa, server shu kalit bilan amalni ikkinchi marta bajarmaydi
        ...(opts.key ? { "Idempotency-Key": opts.key } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(tr("Serverga ulanib bo'lmadi. Internetni tekshiring."), 0);
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = typeof data?.detail === "string" ? data.detail : tr("Xatolik ({0})", res.status);
    throw new ApiError(detail, res.status);
  }
  if (data === null) throw new ApiError(tr("Server javobi tushunarsiz. Birozdan keyin qayta urinib ko'ring."), res.status);
  return data as T;
}

export const newKey = () => Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, "0")).join("");

// Token telefonning shifrlangan xotirasida turadi
const KEY = "resca.session";

export async function loadSession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  // Server manzili ilovaning o'zidan olinadi: u almashsa, eski sessiyada eskisi qolib ketmaydi
  return raw ? { ...(JSON.parse(raw) as Session), server: DEFAULT_SERVER } : null;
}
export const saveSession = (s: Session) => SecureStore.setItemAsync(KEY, JSON.stringify(s));
export const clearSession = () => SecureStore.deleteItemAsync(KEY);

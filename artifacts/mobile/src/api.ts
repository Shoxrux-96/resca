import * as SecureStore from "expo-secure-store";

export const DEFAULT_SERVER = process.env.EXPO_PUBLIC_API_URL ?? "";

export type User = {
  id: number;
  name: string | null;
  username: string;
  role: string;
  venueId: number | null;
  venueName: string | null;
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
  packUnit?: string | null;
  packSize?: number | null;
  isScale?: boolean;
  manufacturer?: string | null;
  country?: string | null;
};
export type Session = { server: string; token: string; user: User };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function request<T>(server: string, path: string, token?: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(server.replace(/\/+$/, "") + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError("Serverga ulanib bo'lmadi. Internet va server manzilini tekshiring.", 0);
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = typeof data?.detail === "string" ? data.detail : `Xatolik (${res.status})`;
    throw new ApiError(detail, res.status);
  }
  if (data === null) throw new ApiError("Server javobi tushunarsiz. Server manzilini tekshiring.", res.status);
  return data as T;
}

// Token telefonning shifrlangan xotirasida turadi
const KEY = "resca.session";

export async function loadSession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  return raw ? (JSON.parse(raw) as Session) : null;
}
export const saveSession = (s: Session) => SecureStore.setItemAsync(KEY, JSON.stringify(s));
export const clearSession = () => SecureStore.deleteItemAsync(KEY);

import { savedToken } from "@/lib/session";
import { tr } from "@/lib/i18n";

export function formatId(id: number, prefix = ""): string {
  const L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return prefix + L[id % 26] + L[Math.floor(id / 26) % 26] + String(id % 1000).padStart(3, "0");
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = savedToken();
  const headers: Record<string, string> = { ...(init?.headers as Record<string, string> || {}) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (init?.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { ...init, headers }).catch(() => {
    throw new Error(tr("Serverga ulanib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring"));
  });
  if (!res.ok) throw new Error(detailText(await res.json().catch(() => null)));
  if (res.status === 204) return undefined as T;
  return res.json();
}

/** Server xabari; maydon tekshiruvi xatosi (422) ro'yxat bo'lib keladi va foydalanuvchiga tushunarsiz. */
function detailText(body: unknown, fallback = tr("Xatolik yuz berdi")): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  return Array.isArray(detail) ? tr("Kiritilgan ma'lumotlarni tekshiring") : fallback;
}

/** api-client-react xatosidagi server xabari. */
export const errorText = (err: unknown, fallback?: string) => detailText((err as { data?: unknown } | null)?.data, fallback);

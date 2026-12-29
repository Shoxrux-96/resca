// Barcha API so'rovlari uchun umumiy qoidalar. Sahifalar `fetch` ni turlicha chaqiradi, shuning uchun u bir joyda o'raladi
import { lang } from "@/lib/i18n";
import { AUTH_KEY, savedToken } from "@/lib/session";

const REUSE_MS = 10 * 60_000;
// Javobi kelmagan yozuvlar: server ularni bajargan bo'lishi mumkin. Odam tugmani yana bossa, o'sha kalit ketadi va amal ikki marta yozilmaydi
const unanswered = new Map<string, { key: string; until: number }>();

// crypto.randomUUID faqat HTTPS da bor, do'kon ichki tarmog'ida sayt HTTP orqali ham ochiladi
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

export function installApiFetch() {
  const send = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    if (typeof input !== "string" || !input.startsWith("/api/")) return send(input, init);
    const headers = new Headers(init?.headers);
    headers.set("X-Lang", lang);
    const token = headers.get("authorization")?.slice(7);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = init?.body ?? "";
    let response: Response;

    if (method === "GET" || typeof body !== "string" || input.startsWith("/api/auth/")) {
      response = await send(input, { ...init, headers });
    } else {
      const request = `${method} ${input}\n${body}`;
      const old = unanswered.get(request);
      unanswered.delete(request);
      const key = old && old.until > Date.now() ? old.key : newKey();
      const keep = () => unanswered.set(request, { key, until: Date.now() + REUSE_MS });
      headers.set("Idempotency-Key", key);
      try {
        response = await send(input, { ...init, headers });
      } catch (error) {
        keep();
        throw error;
      }
      if (response.status >= 500 || response.headers.get("Idempotency-Status") === "pending") keep();
    }

    // Parol almashgan yoki kirish muddati tugagan: xatolar bilan to'lgan sahifa o'rniga kirish sahifasi ochiladi
    if (response.status === 401 && token && token === savedToken()) {
      localStorage.removeItem(AUTH_KEY);
      window.location.assign("/login");
    }
    return response;
  };
}

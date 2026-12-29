export const AUTH_KEY = "restoCrm_auth";

export function savedToken(): string | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) ?? "null")?.token ?? null;
  } catch {
    return null;
  }
}

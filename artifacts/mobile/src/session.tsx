// Kirgan hodim, so'rov yuborish va jonli yangilanish: hamma ekran shu yerdan oladi
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";

import { ApiError, clearSession, loadSession, newKey, request, saveSession, type Session, type User } from "./api";
import { useLive } from "./live";
import { disconnect } from "./push";
import { adoptLanguage, lang, langChosen, tr } from "./i18n";

type Options = { method?: string; key?: string };
type Value = {
  session: Session | null;
  loading: boolean;
  /** Serverda nimadir o'zgarsa ortadi */
  version: number;
  signIn: (s: Session) => void;
  signOut: () => void;
  api: <T>(path: string, body?: unknown, opts?: Options) => Promise<T>;
};
const Context = createContext<Value | null>(null);

export function useSession() {
  const value = use(Context);
  if (!value) throw new Error("SessionProvider yo'q");
  return value;
}
/** Kirgan hodimning o'zi: faqat kirishdan keyin ochiladigan ekranlarda. */
export function useUser(): User {
  return useSession().session?.user ?? { id: 0, name: null, role: "", venueId: null, venueName: null };
}

function Live({ session, onChange }: { session: Session; onChange: () => void }) {
  // Ketma-ket kelgan signallar (masalan, savdo va qoldiq) bitta yangilanishga qo'shiladi
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLive(session.server, session.token, () => { clearTimeout(timer.current); timer.current = setTimeout(onChange, 300); });
  useEffect(() => () => clearTimeout(timer.current), []);
  // Ilova orqa fonda turganda signal kelmaydi: qaytganda hammasi yangilanadi
  useEffect(() => {
    const sub = AppState.addEventListener("change", s => { if (s === "active") onChange(); });
    return () => sub.remove();
  }, [onChange]);
  return null;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  const signOut = useCallback(() => { disconnect().catch(() => {}); clearSession().catch(() => {}); setSession(null); }, []);
  const signIn = useCallback((s: Session) => {
    saveSession(s).then(() => {
      // Telefonda til tanlanmagan bo'lsa, hodimning oldingi tili olinadi; tanlangan bo'lsa, u serverga yoziladi (xabarlar shu tilda keladi)
      if (!adoptLanguage(s.user.language) && langChosen && s.user.language !== lang) request(s.server, "/api/auth/language", s.token, { language: lang }, { method: "PUT" }).catch(() => {});
    }).catch(() => {});
    setSession(s);
  }, []);
  const changed = useCallback(() => setVersion(v => v + 1), []);

  useEffect(() => {
    loadSession().then(async saved => {
      setSession(saved);
      setLoading(false);
      if (!saved) return;
      // Har ochilganda muddat uzayadi va rol yangilanadi; internet yo'q bo'lsa sessiya saqlanib qoladi
      try {
        const fresh = await request<{ token: string; user: User }>(saved.server, "/api/auth/refresh", saved.token, {});
        signIn({ server: saved.server, token: fresh.token, user: fresh.user });
      } catch (e) {
        if ((e as ApiError).status === 401) signOut();
      }
    }).catch(() => setLoading(false));
  }, [signIn, signOut]);

  const api = useCallback(async <T,>(path: string, body?: unknown, opts?: Options): Promise<T> => {
    if (!session) throw new ApiError(tr("Qayta kiring"), 401);
    try {
      return await request<T>(session.server, path, session.token, body, opts);
    } catch (e) {
      if ((e as ApiError).status === 401) signOut();
      throw e;
    }
  }, [session, signOut]);

  const value = useMemo(() => ({ session, loading, version, signIn, signOut, api }), [session, loading, version, signIn, signOut, api]);
  return (
    <Context.Provider value={value}>
      {session ? <Live session={session} onChange={changed} /> : null}
      {children}
    </Context.Provider>
  );
}

/** Ekran paydo bo'lganda va serverda ma'lumot o'zgarganda qayta yuklaydi. Yangisi kelguncha eskisi ko'rinib turadi. */
export function useLoad<T>(path: string | null) {
  const { api, version } = useSession();
  // Javob o'z manzili bilan saqlanadi: boshqa kun tanlansa, eskisining raqamlari yangi sana ostida ko'rinmaydi
  const [result, setResult] = useState<{ path: string; data: T | null; error: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const last = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const mine = ++last.current; // sekin kelgan eski javob yangisini bosib ketmasin
    try {
      const data = await api<T>(path);
      if (mine === last.current) setResult({ path, data, error: "" });
    } catch (e) {
      const error = (e as Error).message;
      if (mine === last.current) setResult(r => ({ path, data: r?.path === path ? r.data : null, error }));
    }
  }, [api, path]);

  // version: serverda nimadir o'zgardi. useFocusEffect ishlatilmaydi: chiqib qayta kirilganda Expo Router uni chaqirmay qoladi
  // eslint-disable-next-line react-hooks/set-state-in-effect -- holat faqat server javobidan keyin yoziladi
  useEffect(() => { load(); }, [load, version]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const setData = (change: (old: T | null) => T) => setResult(r => (r ? { ...r, data: change(r.data) } : r));
  const current = result?.path === path ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? "", load, refresh, refreshing, setData };
}

/** Yozuvchi so'rov. Javob kelmay qolib aynan shu amal qayta yuborilsa, kalit o'zgarmaydi va server uni ikki marta bajarmaydi. */
export function useSend() {
  const { api } = useSession();
  const last = useRef<{ text: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const send = async <T,>(path: string, body: unknown, method = "POST"): Promise<T> => {
    if (running.current) throw new ApiError(tr("Oldingi amal tugashini kuting"), 409);
    const text = `${method} ${path} ${JSON.stringify(body)}`;
    if (last.current?.text !== text) last.current = { text, key: newKey() };
    running.current = true;
    setBusy(true);
    try {
      const out = await api<T>(path, body, { method, key: last.current.key });
      last.current = null;
      return out;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { send, busy };
}

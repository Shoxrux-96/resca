// Jonli yangilanish: serverdan "changed" signali kelsa, ochiq ekranlar ma'lumotini qayta yuklaydi
import { useEffect, useState } from "react";

const listeners = new Set<() => void>();
let version = 0;

export function subscribeLive(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// Yuklovchi useEffect bog'liqliklariga qo'shiladi: qiymat o'zgarsa qayta yuklanadi
export function useLive() {
  const [value, setValue] = useState(version);
  useEffect(() => subscribeLive(() => setValue(version)), []);
  return value;
}

export function connectLive(token: string) {
  let socket: WebSocket | null = null;
  let retry: number | undefined, ping: number | undefined, pending: number | undefined;
  let delay = 1000, stopped = false, wasReady = false, ready = false;

  // Ketma-ket kelgan signallar bitta qayta yuklashga birlashadi
  const changed = () => {
    if (pending !== undefined) return;
    pending = window.setTimeout(() => {
      pending = undefined;
      version += 1;
      listeners.forEach(l => l());
    }, 300);
  };

  const open = () => {
    socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`);
    socket.onopen = () => socket?.send(JSON.stringify({ token }));
    socket.onmessage = e => {
      const { type } = JSON.parse(e.data);
      if (type === "changed") changed();
      if (type === "ready") {
        delay = 1000;
        ready = true;
        if (wasReady) changed(); // uzilib turgan paytdagi o'zgarishlar
        wasReady = true;
      }
    };
    socket.onclose = e => {
      window.clearInterval(ping);
      ready = false;
      if (e.code === 4001) window.clearInterval(spare);
      if (stopped || e.code === 4001) return;
      retry = window.setTimeout(open, delay);
      delay = Math.min(delay * 2, 30000);
    };
    ping = window.setInterval(() => { if (socket?.readyState === WebSocket.OPEN) socket.send("ping"); }, 30000);
  };

  // Tarmoq websocketni o'tkazmasa ham (server javob berayotgan bo'lsa) ekranlar eskirib qolmasin
  const spare = window.setInterval(async () => {
    if (!ready && (await fetch("/api/healthz").then(r => r.ok, () => false)) && !ready && !stopped) changed();
  }, 10_000);

  open();
  return () => {
    stopped = true;
    window.clearInterval(spare);
    window.clearTimeout(retry);
    window.clearTimeout(pending);
    window.clearInterval(ping);
    socket?.close();
  };
}

// Jonli yangilanish: serverdan "changed" signali kelsa, ekran ma'lumotini qayta oladi
import { useEffect, useRef } from "react";

export function useLive(server: string, token: string, onChange: () => void) {
  const callback = useRef(onChange);
  useEffect(() => { callback.current = onChange; });

  useEffect(() => {
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>, ping: ReturnType<typeof setInterval>;
    let delay = 1000, stopped = false, wasReady = false;
    const url = server.replace(/\/+$/, "").replace(/^http/, "ws") + "/api/ws";

    const open = () => {
      socket = new WebSocket(url);
      socket.onopen = () => socket.send(JSON.stringify({ token }));
      socket.onmessage = e => {
        const { type } = JSON.parse(String(e.data));
        if (type === "changed") callback.current();
        if (type === "ready") {
          delay = 1000;
          if (wasReady) callback.current(); // uzilib turgan paytdagi o'zgarishlar
          wasReady = true;
        }
      };
      socket.onclose = () => {
        clearInterval(ping);
        if (stopped) return;
        retry = setTimeout(open, delay);
        delay = Math.min(delay * 2, 30000);
      };
      ping = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send("ping"); }, 30000);
    };

    open();
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(ping);
      socket.close();
    };
  }, [server, token]);
}

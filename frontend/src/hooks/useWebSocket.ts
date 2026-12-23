import { useEffect, useRef, useState } from "react";
import type { WsMessage } from "../types";

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "offline";

interface UseWebSocketOptions {
  path: string | null;
  onMessage: (msg: WsMessage) => void;
  onReconnect?: () => void;
}

export function useWebSocket({ path, onMessage, onReconnect }: UseWebSocketOptions) {
  const [state, setState] = useState<ConnectionState>(path ? "connecting" : "offline");
  const onMessageRef = useRef(onMessage);
  const onReconnectRef = useRef(onReconnect);

  onMessageRef.current = onMessage;
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!path) {
      setState("offline");
      return;
    }

    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;
    let hasConnectedOnce = false;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setState(hasConnectedOnce ? "reconnecting" : "connecting");

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}${path}`;
      socket = new WebSocket(url);

      socket.onopen = () => {
        if (cancelled) return;
        const wasReconnect = hasConnectedOnce;
        hasConnectedOnce = true;
        attempt = 0;
        setState("connected");
        if (wasReconnect && onReconnectRef.current) {
          onReconnectRef.current();
        }
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send("ping");
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        if (event.data === "pong") return;
        try {
          const parsed = JSON.parse(event.data) as WsMessage;
          onMessageRef.current(parsed);
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (cancelled) return;
        setState(navigator.onLine ? "reconnecting" : "offline");
        const delay = Math.min(10000, 1000 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.close();
        }
      };
    };

    const handleOnline = () => {
      if (!cancelled && (!socket || socket.readyState === WebSocket.CLOSED)) {
        attempt = 0;
        connect();
      }
    };
    const handleOffline = () => {
      setState("offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    connect();

    return () => {
      cancelled = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (socket) socket.close();
    };
  }, [path]);

  return state;
}

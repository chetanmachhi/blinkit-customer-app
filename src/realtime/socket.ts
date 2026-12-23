import { io, Socket } from "socket.io-client";
import { env } from "../config/env";
import { getClientAccessToken } from "../api/client";

export const REALTIME_EVENTS = {
  RIDER_LOCATION: "rider:location",
  ORDER_UPDATED: "order:updated",
  TRACK_ORDER: "track:order",
  UNTRACK_ORDER: "untrack:order",
} as const;

/** Retry delay after an auth failure; the REST refresh flow renews the token meanwhile. */
const AUTH_RETRY_MS = 15000;

/** "http://host:3000/api" -> "http://host:3000" (RN's URL polyfill has no .origin). */
const socketOrigin = (): string => {
  const match = env.API_BASE_URL.match(/^(https?:\/\/[^/]+)/i);
  return match ? match[1] : env.API_BASE_URL;
};

let socket: Socket | null = null;
let users = 0;
let authRetry: ReturnType<typeof setTimeout> | null = null;

/** One shared connection, open while at least one screen uses it. */
export const acquireSocket = (): Socket => {
  users += 1;
  if (socket) return socket;

  const s = io(socketOrigin(), {
    transports: ["websocket"],
    // Read on every (re)connect, so refreshed tokens are used automatically.
    auth: (cb) => cb({ token: getClientAccessToken() ?? "" }),
  });

  // socket.io does not retry auth failures by itself.
  s.on("connect_error", (err) => {
    if (err.message !== "unauthorized" || authRetry) return;
    authRetry = setTimeout(() => {
      authRetry = null;
      if (socket === s && !s.connected) s.connect();
    }, AUTH_RETRY_MS);
  });

  socket = s;
  return s;
};

export const releaseSocket = (): void => {
  users = Math.max(0, users - 1);
  if (users > 0 || !socket) return;
  if (authRetry) clearTimeout(authRetry);
  authRetry = null;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
};

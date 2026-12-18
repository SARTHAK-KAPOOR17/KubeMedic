import { io } from "socket.io-client";

export const API = import.meta.env.VITE_COLLECTOR_URL || "http://localhost:4000";

// websocket-only: avoids sticky-session issues behind ingress
export const socket = io(API, { transports: ["websocket"] });

export const getIncidents = () => fetch(`${API}/api/incidents`).then((r) => r.json());
export const injectChaos = (type, target) =>
  fetch(`${API}/api/chaos/${type}/${target}`, { method: "POST" }).then((r) => r.json());
export const resetChaos = () => fetch(`${API}/api/chaos/reset`, { method: "POST" }).then((r) => r.json());
export const approve = (id) => fetch(`${API}/api/incidents/${id}/approve`, { method: "POST" }).then((r) => r.json());

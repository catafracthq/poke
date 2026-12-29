import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { poke, type Poke } from "@catafract/poke";
export const page = (id: string, ui: () => ReactNode, more: Partial<Poke> = {}) =>
  poke({ id, mount(root) { const app = createRoot(root); app.render(ui()); return () => app.unmount(); }, ...more });
export const send = (method: string, url: string, body?: unknown) =>
  fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));

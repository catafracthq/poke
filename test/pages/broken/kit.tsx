import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { poke, type Poke } from "@catafract/poke";
export const page = (id: string, node: () => ReactNode, api: Poke["api"] = () => ({}), more: Partial<Poke> = {}) =>
  poke({ id, mount(root) { const app = createRoot(root); app.render(node()); return () => app.unmount(); }, api, ...more });
export const send = (method: string, path: string, body?: unknown) =>
  fetch(path, { method, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.ok, () => false);

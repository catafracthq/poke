import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { poke, type Poke } from "@catafracthq/poke";

export function fixture(id: string, bug: string, page: (broken: boolean) => ReactNode, more: Partial<Poke> = {}) {
  return poke({
    id,
    bug,
    maxSteps: 10,
    mount(root, ctx) {
      const app = createRoot(root);
      app.render(page(ctx.bug === bug));
      return () => app.unmount();
    },
    ...more,
  });
}

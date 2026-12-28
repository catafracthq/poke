import { bodies, holdFetch } from "./network.ts";

const KEEP = [
  "setTimeout",
  "clearTimeout",
  "setInterval",
  "clearInterval",
  "setImmediate",
  "clearImmediate",
  "queueMicrotask",
  "MessageChannel",
  "performance",
  "Request",
  "Response",
  "Headers",
  "URL",
  "URLSearchParams",
  "AbortController",
  "AbortSignal",
  "TextEncoder",
  "TextDecoder",
  "crypto",
] as const;

export async function openDom(url: string) {
  const raw = Object.fromEntries(KEEP.map((name) => [name, (globalThis as any)[name]]));
  const NativeForm = FormData;
  const NativeRequest = Request;
  const { GlobalRegistrator } = await import("@happy-dom/global-registrator");
  GlobalRegistrator.register({ url, width: 1280, height: 800, settings: { fetch: { disableSameOriginPolicy: true } } });
  Object.assign(globalThis, raw);
  class PageRequest extends NativeRequest {
    constructor(input: any, init?: any) {
      const body = init?.body;
      const form = body instanceof FormData;
      const sent = form ? new NativeForm() : body;
      if (form) for (const [key, value] of body.entries()) sent.append(key, typeof value === "string" ? value : "(file)");
      super(input instanceof NativeRequest ? input : new URL(String(input), location.href), init && { ...init, body: sent });
      if (form) bodies.set(this, body);
      else if (body == null && bodies.has(input)) bodies.set(this, bodies.get(input));
    }
    clone(): any {
      return new PageRequest(super.clone(), bodies.has(this) ? { body: bodies.get(this) } : undefined);
    }
  }
  Object.assign(globalThis, { Request: PageRequest });
  holdFetch();
  class Silent extends EventTarget {
    readyState = 0;
    close() {}
    send() {}
  }
  class NoXhr {
    constructor() {
      throw new Error("Poke holds fetch only: XMLHttpRequest is not supported");
    }
  }
  class Watcher {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  (globalThis as any).ResizeObserver ??= Watcher;
  (globalThis as any).IntersectionObserver ??= Watcher;
  (Element.prototype as any).getAnimations ??= () => [];
  Object.assign(globalThis, { WebSocket: Silent, EventSource: Silent, XMLHttpRequest: NoXhr });
}

export function stubModules(files: Record<string, string>) {
  Bun.plugin({
    name: "poke",
    setup(build) {
      build.onLoad({ filter: /\.module\.(css|scss|sass|less)$/ }, () => ({
        loader: "object",
        exports: { default: new Proxy({}, { get: (_, key) => String(key) }) },
      }));
      build.onLoad({ filter: /(?<!\.module)\.(css|scss|sass|less)$/ }, () => ({ loader: "object", exports: {} }));
      build.onLoad({ filter: /\.(svg|png|jpe?g|gif|webp|avif|woff2?)$/ }, ({ path }) => ({ loader: "object", exports: { default: path } }));
      for (const [name, file] of Object.entries(files)) {
        build.module(name, async () => ({ loader: "object", exports: await import(file) }));
      }
    },
  });
}

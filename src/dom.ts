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
  const { GlobalRegistrator } = await import("@happy-dom/global-registrator");
  GlobalRegistrator.register({ url, width: 1280, height: 800, settings: { fetch: { disableSameOriginPolicy: true } } });
  Object.assign(globalThis, raw);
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

import type { ApiRequest, Poke } from "./types.ts";

export const bodies = new WeakMap<Request, unknown>();
export const wire: { fetch: typeof fetch | null } = { fetch: null };

export function holdFetch() {
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => (wire.fetch ? wire.fetch(input, init) : Promise.reject(new TypeError("Failed to fetch")))) as typeof fetch;
}

export interface Call extends ApiRequest {
  id: number;
  by: string;
  turn: number;
  press: number;
  at: number;
  value: string | null;
  failed?: boolean;
  textBefore: Set<string>;
  resolve(response: Response): void;
  reject(error: unknown): void;
}

export const label = (call: ApiRequest) => {
  const query = new URLSearchParams(call.query).toString();
  return `${call.method} ${call.path}${query ? `?${query}` : ""}`;
};

export const changesData = (call: ApiRequest) => !["GET", "HEAD", "OPTIONS"].includes(call.method);

function readBody(body: unknown): unknown {
  if (body == null) return null;
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return body;
    }
  }
  if (typeof (body as FormData).entries === "function") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of (body as FormData).entries()) out[key] = typeof value === "string" ? value : "(file)";
    return out;
  }
  return "(binary)";
}

export class Network {
  waiting: Call[] = [];
  started: Call[] = [];
  answered: Call[] = [];
  unknown: string[] = [];
  by = "";
  turn = 0;
  press = 0;
  value: string | null = null;
  heard = "";
  cause: Call | null = null;
  textNow = new Set<string>();
  private state: unknown;

  constructor(private spec: Poke) {
    this.state = spec.state?.();
  }

  fetch = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const request = typeof input === "object" && "headers" in input ? (input as Request) : null;
    const url = new URL(request ? request.url : String(input), location.href);
    const signal = init.signal ?? request?.signal;
    if (signal?.aborted) return Promise.reject(signal.reason);
    return new Promise((resolve, reject) => {
      const call: Call = {
        id: this.started.length + 1,
        method: (init.method ?? request?.method ?? "GET").toUpperCase(),
        url: url.href,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers: Object.fromEntries(new Headers(init.headers ?? request?.headers)),
        body: readBody(init.body ?? (request && bodies.get(request))),
        by: this.cause?.by ?? this.by,
        turn: this.cause?.turn ?? this.turn,
        press: this.cause?.press ?? this.press,
        at: Date.now(),
        value: this.cause ? this.cause.value : this.value,
        textBefore: this.textNow,
        resolve,
        reject,
      };
      if (request?.body && init.body == null && !bodies.has(request)) {
        void request
          .clone()
          .text()
          .then((text) => (call.body = readBody(text)));
      }
      this.started.push(call);
      this.waiting.push(call);
      signal?.addEventListener("abort", () => {
        this.waiting = this.waiting.filter((other) => other !== call);
        reject(signal.reason);
      });
    });
  };

  private take(index: number): Call {
    const [call] = this.waiting.splice(index, 1);
    if (!call) throw new Error(`no request is waiting at position ${index}`);
    this.answered.push(call);
    return call;
  }

  async finish(how: "answer" | "fail" | "cut", index: number): Promise<Call> {
    const call = this.take(index);
    call.failed = how !== "answer";
    this.cause = call;
    if (how === "cut") {
      call.reject(new TypeError("Failed to fetch"));
      return call;
    }
    if (how === "fail") {
      call.resolve(Response.json({ error: "Internal Server Error" }, { status: 500 }));
      return call;
    }
    const { method, url, path, query, headers, body } = call;
    const result = await this.spec.api?.({ method, url, path, query, headers, body }, this.state);
    if (result !== undefined && !(result instanceof Response)) this.heard += JSON.stringify(result);
    if (result === undefined) this.unknown.push(label(call));
    if (result === undefined) call.resolve(Response.json({ error: "Not Found" }, { status: 404 }));
    else call.resolve(result instanceof Response ? result : Response.json(result));
    return call;
  }
}

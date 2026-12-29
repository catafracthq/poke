import { targetOf } from "./attack.ts";
import { changesData, label, Network, wire, type Call } from "./network.ts";
import { controls, enterSends, isFake, hasDialog, inDialog, isEmpty, isSubmit, labelText, nameOf, perform, scopeOf, texts, valuesFor, visible, type Control } from "./page.ts";
import type { Action, Poke, Problem, Snapshot } from "./types.ts";

export interface Clock {
  pause(): Promise<void>;
  advance(ms: number): Promise<void>;
  timers(): number;
}

export const RULES = [
  "no-uncaught-error",
  "fake-api-knows-request",
  "control-has-name",
  "blocked-button-says-why",
  "required-field-is-marked",
  "click-does-something",
  "failed-request-says-so",
  "loading-ends",
  "double-click-sends-once",
  "late-answer-is-ignored",
] as const;

const ALERTS = "[role='alert'],[role='status'],[aria-live='polite'],[aria-live='assertive']";
const FIELDS = "input,select,textarea,[contenteditable='true']";
const NOT_REASONS = "label,button,a,select,option,legend,h1,h2,h3,h4,h5,h6";
const DOTS = /(…|\.\.\.)$/;
const BUSY = /^(loading|saving|sending|cargando|guardando|enviando)\b/i;
const DOING = /^((?!(some|any|every|no)thing\b)\p{L}+(ing|ando|iendo)|please wait|one moment|un momento|espera|espere)(?!\p{L})/iu;
const FAILED = /\b(fail\w*|errors?|couldn[’']?t|could not|cannot|can[’']?t|didn[’']?t|did not|not|wrong|try again|fall[oóa]\w*|no (se )?(pud\w*|pued\w*|podemos|logr\w*|fue posible|es posible|h[ae]\w* (podido|logrado))|trouble|int[eé]nta\w*)(?!\p{L})/iu;
const isBusy = (text: string) => !FAILED.test(text) && (DOTS.test(text) ? BUSY.test(text) || DOING.test(text) : BUSY.test(text) && text.split(" ").length <= 4);

const EMPTY = /required|missing|empty|blank|fill|enter|this field|obligatori|vac[ií]o|falta|complet|escrib|este campo/i;

const NOTHING = /^(you have |there (is|are) |a[uú]n )?(no|nothing|empty|0|sin|ning[uú]n\w*|vac[ií]o)(?!\p{L})/iu;
const EXCUSE = /conn|conex|internet|network|\bred\b|offline|serv|load|carg|access|acces|permis|respon|respues|refresh|retry|reintent|actualiz/i;
const saysNothing = (text: string) => NOTHING.test(text) && !FAILED.test(text) && !EXCUSE.test(text);

const TO_TOP = /\b(top|arriba|inicio)\b/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const still = (text: string) => text.replace(/\d+/g, "0");
const shape = ({ path, value }: Call) =>
  path
    .split("/")
    .slice(1)
    .map((part) => (/\d/.test(part) || decodeURIComponent(part) === value ? ":id" : part))
    .join("/");

const minus = (list: string[], ...known: Iterable<string>[]) => {
  const all = new Set(known.flatMap((set) => [...set]));
  return list.filter((text) => !all.has(text));
};

const origin = ({ by }: Call) => (by.startsWith("click ") ? by.split('"')[0]! : by);

const clickable = ({ kind, off }: Control) => !off && kind !== "field" && kind !== "list";

function alike(all: Control[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const { el, key } of all) {
    const box = el.closest("table,ul,ol,[role='grid'],[role='listbox'],[role='menu']");
    let place = key;
    if (box) {
      const path: string[] = [];
      for (let node: Element | null = el; node && node !== box; node = node.parentElement) path.push(node.tagName);
      place = `${path.join("<")}<${box.tagName}`;
    }
    groups.set(place, [...(groups.get(place) ?? []), key]);
  }
  return [...groups.values()];
}

interface Look {
  html: string;
  text: string[];
  names: string[];
}

export class Session {
  readonly network: Network;
  readonly root: HTMLElement;
  effects: string[] = [];
  private steps: Problem[] = [];
  private errors: string[] = [];
  private touched = new WeakSet<Element>();
  private marked = new Set<string>();
  private failureText = new Set<string>();
  private stop: void | (() => void) = undefined;
  private undo: (() => void)[] = [];
  readonly alive = new Set<string>();

  constructor(
    readonly spec: Poke,
    private clock: Clock,
    private quietClicks: ReadonlySet<string>,
    private only: readonly string[] | null,
    private known: ReadonlySet<string> = new Set(),
  ) {
    this.network = new Network(spec);
    this.root = document.createElement("div");
  }

  async open(bug?: string) {
    const head = new Set(document.head.childNodes);
    this.undo.push(() => [...document.head.childNodes].filter((node) => !head.has(node)).forEach((node) => node.remove()));
    document.body.replaceChildren(this.root);
    const cookies = document.cookie.split("; ").filter(Boolean);
    this.undo.push(() => {
      for (const item of document.cookie.split("; ")) document.cookie = `${item.split("=")[0]}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      for (const item of cookies) document.cookie = `${item}; path=/`;
    });
    const { title } = document;
    this.undo.push(() => void (document.title = title));
    for (const el of [document.documentElement, document.body]) {
      const old = [...el.attributes].map(({ name, value }) => [name, value] as const);
      this.undo.push(() => {
        for (const { name } of [...el.attributes]) el.removeAttribute(name);
        for (const [name, value] of old) el.setAttribute(name, value);
      });
    }
    localStorage.clear();
    sessionStorage.clear();
    history.replaceState(null, "", this.spec.url ?? "/");
    this.listen();
    this.stop = await this.spec.mount(this.root, { bug });
    await this.clock.pause();
  }

  async close() {
    await this.stop?.();
    await this.clock.pause();
    for (const undo of this.undo.reverse()) undo();
    document.body.replaceChildren();
  }

  failures = () => [...this.errors];

  error(error: unknown) {
    if ((error as Error)?.name === "AbortError") return;
    this.errors.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  }

  private swap(target: any, key: string, value: unknown) {
    const old = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, writable: true, value });
    this.undo.push(() => (old ? Object.defineProperty(target, key, old) : delete target[key]));
  }

  private on(type: string, handler: (event: any) => void, capture = false) {
    window.addEventListener(type, handler, capture);
    this.undo.push(() => window.removeEventListener(type, handler, capture));
  }

  private listen() {
    const effect = (name: string, result?: unknown) => () => {
      this.effects.push(name);
      return result;
    };
    this.swap(globalThis, "fetch", this.network.fetch);
    wire.fetch = this.network.fetch as typeof fetch;
    this.undo.push(() => void (wire.fetch = null));
    const guard = (run: unknown) => {
      if (typeof run !== "function") return run;
      return (...args: unknown[]) => {
        try {
          return run(...args);
        } catch (error) {
          this.error(error);
        }
      };
    };
    for (const name of ["setTimeout", "setInterval", "setImmediate", "queueMicrotask"] as const) {
      const real = globalThis[name] as any;
      if (real) this.swap(globalThis, name, (run: unknown, ...rest: unknown[]) => real(guard(run), ...rest));
    }
    this.swap(globalThis, "reportError", (error: unknown) => this.error(error));
    this.swap(globalThis, "open", effect("open", null));
    this.swap(globalThis, "alert", effect("alert"));
    this.swap(globalThis, "confirm", effect("confirm", true));
    this.swap(globalThis, "prompt", effect("prompt", "Ana"));
    this.swap(globalThis, "print", effect("print"));
    this.swap(Element.prototype, "scrollIntoView", effect("scroll"));
    const also = (target: any, key: string, name: string) => {
      const real = target[key];
      const { effects } = this;
      this.swap(target, key, function (this: unknown, ...args: unknown[]) {
        effects.push(name);
        return real.apply(this, args);
      });
    };
    for (const key of ["scroll", "scrollTo", "scrollBy"]) {
      also(Element.prototype, key, "scroll");
      also(globalThis, key, "scroll");
    }
    for (const key of ["back", "forward", "go"]) also(history, key, "leave");
    also(HTMLMediaElement.prototype, "play", "play");
    if (isFake()) this.fakeFiles();
    this.swap(navigator, "clipboard", { writeText: async () => void this.effects.push("copy"), readText: async () => "" });
    const leave = (event: Event, what: string) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      this.effects.push(what);
    };
    this.on("click", (event) => {
      if ((event.target as Element).matches?.("input[type='file']")) this.effects.push("file");
    }, true);
    this.on("click", (event) => {
      const opener = (event.target as Element).closest?.("[popovertarget]");
      if (opener && !event.defaultPrevented && document.getElementById(opener.getAttribute("popovertarget")!)) this.effects.push("popover");
    });
    this.on("click", (event) => {
      const link = (event.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link) return;
      if (link.getAttribute("href") !== "#") leave(event, "leave");
      else if (!event.defaultPrevented && TO_TOP.test(nameOf(link))) this.effects.push("scroll");
    });
    this.on("submit", (event) => leave(event, "send"));
    this.on("invalid", () => this.effects.push("bubble"), true);
    this.on("error", (event) => event.error && this.error(event.error));
  }

  private fakeFiles() {
    const { effects } = this;
    let files = 0;
    for (const key of ["reload", "assign", "replace"]) this.swap(location, key, () => void effects.push("leave"));
    this.swap(URL, "createObjectURL", () => `blob:https://app.test/${++files}`);
    this.swap(URL, "revokeObjectURL", () => {});
    const send = HTMLAnchorElement.prototype.dispatchEvent;
    this.swap(HTMLAnchorElement.prototype, "dispatchEvent", function (this: HTMLAnchorElement, event: Event) {
      if (event.type !== "click" || this.isConnected) return send.call(this, event);
      const go = HTMLElement.prototype.dispatchEvent.call(this, event);
      if (go) effects.push("leave");
      return go;
    });
  }

  private look(): Look {
    const values = [...document.querySelectorAll<HTMLInputElement>("input,select,textarea")].map((el) => `${el.value}|${el.checked}`);
    const { started, waiting } = this.network;
    for (const el of document.querySelectorAll("*")) if (el.scrollLeft || el.scrollTop) values.push(`${el.scrollLeft}|${el.scrollTop}`);
    return {
      html: [document.body.innerHTML, document.title, location.href.replace(/#$/, ""), values, this.effects.length, started.length, waiting.length].join("\n"),
      text: texts(document.body),
      names: controls(document).map(({ key }) => key),
    };
  }

  private add(rule: string, where: string, message: string) {
    this.steps.push({ rule, where, message });
  }

  private async later(done: () => boolean, ...waits: number[]): Promise<boolean> {
    if (done()) return true;
    for (const ms of waits) {
      await this.clock.advance(ms);
      if (done()) return true;
    }
    return false;
  }

  private errorsBefore = 0;
  private effectsBefore = 0;
  private double: { on: string; turn: number; done: boolean } | null = null;

  private since(name: string) {
    return this.effects.slice(this.effectsBefore).includes(name);
  }

  async act(action: Action) {
    this.network.cause = null;
    await this.step(action);
    this.network.cause = null;
    this.checkDouble();
    if (action.do === "click") this.checkAgain();
  }

  private async step(action: Action) {
    this.steps = [];
    this.errorsBefore = this.errors.length;
    this.effectsBefore = this.effects.length;
    const before = this.look();
    const startedBefore = this.network.started.length;
    this.network.textNow = new Set(before.text);
    if (action.do === "wait") {
      await this.clock.advance(action.ms);
      return;
    }
    if (action.do === "answer all") {
      for (let left = this.network.waiting.length; left > 0 && this.network.waiting.length; left--) {
        this.network.textNow = this.network.waiting[0]!.textBefore;
        await this.network.finish("answer", 0);
        await this.clock.pause();
      }
      return;
    }
    if (action.do === "answer" || action.do === "fail" || action.do === "cut") {
      const call = this.network.waiting[action.call];
      const older = this.newerAnswered(call);
      if (call) this.network.textNow = call.textBefore;
      const done = await this.network.finish(action.do, action.call);
      await this.clock.pause();
      this.network.cause = null;
      this.shown.set(done.id, minus(texts(document.body), before.text));
      if (action.do !== "answer") await this.checkFailure(done, before);
      if (older) this.checkLate(done, older, before);
      return;
    }
    const target = "on" in action ? controls(document).find((control) => control.key === action.on) : undefined;
    if (action.do !== "escape") this.network.by = "on" in action ? `${action.do === "type" || action.do === "pick" ? "use" : action.do} ${action.on}` : action.do;
    if (action.do !== "escape") this.network.turn++;
    if (action.do !== "escape") this.network.value = "value" in action ? action.value : null;
    if (action.do === "double click") this.double = { on: action.on, turn: this.network.turn, done: false };
    const required = target ? this.requiredFor(target, action) : [];
    if (target) this.touched.add(scopeOf(target.el));
    if (action.do === "fill") for (const form of document.querySelectorAll("form,dialog,[role='dialog']")) this.touched.add(form);
    if (action.do === "fill") this.touched.add(document.body);
    const current = target && this.isCurrent(target.el);
    await perform({ document, pause: () => this.clock.pause().then(() => void this.network.press++), values: this.spec.values }, action);
    await this.clock.pause();
    const fresh = this.network.started.slice(startedBefore);
    if (required.length) await this.checkRequired(required, fresh, before, isSubmit(target!.el));
    if (action.do === "click" && target && !current) await this.checkClick(target, before);
  }

  private isCurrent(el: Element) {
    if (el.matches("[aria-selected='true'],[aria-pressed='true'],[aria-current]:not([aria-current='false']),[role='radio'][aria-checked='true'],input:checked[type='radio']")) return true;
    return el instanceof HTMLAnchorElement && el.href === location.href;
  }

  private async checkClick(target: Control, before: Look) {
    const waiting = this.network.waiting.length > 0;
    const changed = () => this.look().html !== before.html || (document.activeElement !== target.el && document.activeElement !== document.body && document.activeElement !== null);
    if (changed() || (await this.changedLater(changed, before))) this.alive.add(target.key);
    else if (this.isMain(target) && this.reasonFor(target.el)) return;
    else if (!waiting && !this.quietClicks.has(target.key) && !this.quietClicks.has("*")) this.add("click-does-something", target.key, "a click changes nothing on the page");
  }

  private async changedLater(changed: () => boolean, before: Look) {
    await this.clock.advance(1000);
    if (!changed()) return false;
    const first = this.look();
    if (still(first.html) !== still(before.html)) return true;
    const numbers = (look: Look) => look.html.match(/\d+/g) ?? [];
    await this.clock.advance(1000);
    const [a, b, c] = [numbers(before), numbers(first), numbers(this.look())];
    return a.length !== c.length || a.some((item, at) => item !== b[at] && b[at] === c[at]);
  }

  private checkAgain() {
    const { started, waiting, turn } = this.network;
    const text = (call: Call) => `${call.by} ${label(call)} ${JSON.stringify(call.body)}`;
    const twice = started.find((call) => {
      if (call.turn !== turn || !call.by.startsWith("click ") || !changesData(call) || call.method === "PUT") return false;
      const before = started.filter((old) => old.turn < turn && old.by === call.by && changesData(old));
      const { turn: last } = before.at(-1) ?? {};
      return before.some((old) => old.turn === last && waiting.includes(old) && text(old) === text(call));
    });
    if (twice) this.add("double-click-sends-once", twice.by.slice(6), `pressed again while the first request is still being sent, it sends the same request twice: ${label(twice)}`);
  }

  private checkDouble() {
    const { double } = this;
    if (!double || double.done) return;
    const sent = this.network.started.filter((call) => changesData(call) && call.turn === double.turn && call.by === `double click ${double.on}`);
    const text = (call: Call) => `${label(call)} ${JSON.stringify(call.body)}`;
    const plain = (call: Call) => text(call).replace(UUID, (id) => (this.network.heard.includes(id) ? id : "<id>"));
    const twice = sent.find((call, index) =>
      sent.slice(0, index).some((old) => !old.failed && old.at === call.at && (text(old) === text(call) || (old.press !== call.press && plain(old) === plain(call)))),
    );
    if (!twice) return;
    double.done = true;
    this.add("double-click-sends-once", double.on, `a double click sends the same request twice: ${text(twice).slice(0, 200)}`);
  }

  private newerAnswered(call: Call | undefined): Call | undefined {
    if (!call || changesData(call) || !/^(use|click) /.test(call.by)) return;
    const alike = (other: Call) => origin(other) === origin(call) && other.method === call.method && shape(other) === shape(call);
    if (this.network.started.findLast(alike)?.url === call.url) return;
    return this.network.answered.find((other) => other.turn > call.turn && alike(other) && other.url !== call.url);
  }

  private race(): Snapshot["race"] {
    const { waiting, by } = this.network;
    const old = waiting.findIndex((call) => this.newerAnswered(call));
    if (old >= 0) return { again: null, call: old };
    const twins = waiting.filter((call) => !changesData(call) && /^(use|click) /.test(call.by) && waiting.some((other) => other.turn !== call.turn && origin(other) === origin(call) && shape(other) === shape(call) && other.url !== call.url));
    if (twins.length) return { again: null, call: waiting.indexOf(twins.at(-1)!) };
    const typing = by.startsWith("use ") && waiting.some((call) => call.by === by && !changesData(call));
    if (by.startsWith("click ") && waiting.some((call) => call.by === by && !changesData(call))) return { again: by, call: null };
    return { again: typing ? by.slice(4) : null, call: null };
  }

  private checkLate(old: Call, newer: Call, before: Look) {
    const now = texts(document.body);
    if (this.shown.get(newer.id)?.some((text) => before.text.includes(text) && !now.includes(text))) {
      this.add("late-answer-is-ignored", `${old.method} /${shape(old)}`, `the late answer to ${label(old)} replaced the answer to the newer ${label(newer)}`);
    }
  }

  private async checkFailure(call: Call, before: Look) {
    const start = Date.now();
    const attempts = this.network.started.length;
    const retried = () => this.network.started.slice(attempts).some((other) => other.method === call.method && other.path === call.path);
    const newer = () => this.network.started.some((other) => other.id > call.id && other.method === call.method && other.path === call.path);
    const said = () => {
      const now = texts(document.body);
      const same = Date.now() === start;
      const old = new Set([...call.textBefore, ...before.text].map(still));
      const fresh = minus(now, call.textBefore, before.text).filter((text) => !isBusy(text) && (changesData(call) || !saysNothing(text)) && (same || !old.has(still(text))));
      const back = now.filter((text) => FAILED.test(text) && !before.text.includes(text));
      const named = controls(document).filter(({ name, key }) => FAILED.test(name) && !before.names.includes(key)).map(({ key }) => key);
      fresh.push(...back, ...named);
      for (const text of fresh) this.failureText.add(text);
      return fresh.length > 0 || now.some((text) => this.failureText.has(text)) || this.errors.length > this.errorsBefore || this.since("alert") || this.since("leave");
    };
    const movedOn = this.network.turn > call.turn;
    const replaced = /^(use |fill)/.test(call.by) && newer();
    if (replaced || (!changesData(call) && (newer() || movedOn))) return void said();
    if (await this.later(() => said() || retried(), 1000)) return;
    const sibling = () => this.network.waiting.findIndex((other) => other.turn === call.turn && other.by === call.by && !changesData(other));
    for (let at = changesData(call) ? -1 : sibling(); at >= 0; at = sibling()) {
      await this.network.finish("fail", at);
      await this.clock.pause();
      this.network.cause = null;
    }
    if (await this.later(() => said() || retried(), 10_000, 20_000)) return;
    const empty = changesData(call) ? undefined : minus(texts(document.body), call.textBefore, before.text).find(saysNothing);
    this.add("failed-request-says-so", `${call.method} ${call.path}`, `${label(call)} failed and the page ${empty ? `says "${empty}", as if there were none` : "shows no message"}`);
  }

  private requiredFor(target: Control, action: Action): Control[] {
    const submits = action.do === "click" ? this.isMain(target) : action.do === "enter" && enterSends(target.el) !== null;
    const sender = action.do === "enter" ? enterSends(target.el)?.button : target.el;
    if (!submits || sender?.hasAttribute("formnovalidate")) return [];
    const scope = scopeOf(target.el);
    return controls(document).filter(
      ({ el, off, kind }) => !off && ["field", "list", "box"].includes(kind) && scope.contains(el) && this.isRequired(el) && isEmpty(el) && el.matches("input,select,textarea"),
    );
  }

  private isRequired(el: HTMLElement) {
    if (el.matches("[type='radio']")) return false;
    return el.matches("[required],[aria-required='true']") || /\*\s*$|\((required|obligatorio)\)/i.test(labelText(el));
  }

  private dressing(el: HTMLElement) {
    const box = el.closest("label")?.parentElement ?? el.parentElement;
    const whole = box?.matches("form,dialog,[role='dialog'],body");
    const next = (el.closest("label") ?? el).nextElementSibling;
    const said = !box ? "" : !whole ? texts(box) : next && !next.matches(NOT_REASONS) && !next.querySelector(FIELDS) ? texts(next).filter((text) => EMPTY.test(text)) : "";
    return `${el.className}|${el.getAttribute("style")}|${box?.className}|${box?.getAttribute("style")}|${said}`;
  }

  private async checkRequired(required: Control[], fresh: Call[], before: Look, submits: boolean) {
    const sent = fresh.find(changesData);
    if (sent) {
      const first = required.find(({ el }) => isEmpty(el)) ?? required[0]!;
      this.add("required-field-is-marked", first.key, `${label(sent)} was sent while this required field is empty`);
      return;
    }
    const gone = submits && required.find(({ el }) => !el.isConnected);
    if (gone) {
      this.add("required-field-is-marked", gone.key, "the page moved on while this required field is empty");
      return;
    }
    const bubbled = () => this.since("bubble");
    const isMarked = ({ el, key, name }: Control) => {
      if (!el.isConnected || !visible(el) || bubbled()) return true;
      if (el.matches("[aria-invalid='true'],[data-invalid]")) return true;
      const plain = name.replace(/\W+$/, "").toLowerCase();
      const first = this.styles.get(key)?.text ?? before.text;
      const now = texts(document.body);
      const told = (list: string[]) => list.filter((text) => plain && text.toLowerCase().includes(plain));
      const mentions = told(now).length > told(first).length || told(minus(now, first)).length > 0;
      if (mentions || this.styles.get(key)?.look !== this.dressing(el)) this.marked.add(key);
      return this.marked.has(key);
    };
    await this.later(() => required.every(isMarked), 1000);
    for (const control of required) {
      if (!isMarked(control)) this.add("required-field-is-marked", control.key, "the form was not sent, but nothing marks this empty required field");
    }
  }

  private styles = new Map<string, { look: string; text: string[] }>();
  private shown = new Map<number, string[]>();

  private seen = new Set<string>();
  private fresh = new Set<string>();

  remember() {
    const keys = controls(document).filter(clickable).map(({ key }) => key);
    const fresh = keys.filter((key) => !this.seen.has(key));
    if (this.seen.size === 0) this.fresh.clear();
    else if (fresh.length) this.fresh = new Set(fresh);
    this.seen = new Set(keys);
    for (const { el, key } of controls(document)) if (this.isRequired(el) && !this.styles.has(key)) this.styles.set(key, { look: this.dressing(el), text: texts(document.body) });
  }

  private isMain({ el, name, kind }: Control): boolean {
    if (kind !== "button" || el.getAttribute("role") === "combobox") return false;
    if (this.spec.main?.includes(name)) return true;
    if (isSubmit(el)) return true;
    const dialog = inDialog(el);
    if (!dialog || el.closest("form")) return false;
    const buttons = [...dialog.querySelectorAll("button")].filter((item) => visible(item));
    const inGroup = (item: Element) => buttons.filter((other) => other.parentElement === item.parentElement).length > 1;
    return el === buttons.filter(inGroup).at(-1);
  }

  private reasonFor(el: HTMLElement): boolean {
    const doc = el.ownerDocument;
    if (el.getAttribute("title")) return true;
    const described = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).some((id) => doc.getElementById(id)?.textContent?.trim());
    if (described) return true;
    const scope = scopeOf(el);
    if ([...doc.querySelectorAll(ALERTS)].some((alert) => visible(alert) && texts(alert).length > 0)) return true;
    for (const field of scope.querySelectorAll("[aria-invalid='true']")) {
      if (visible(field)) return true;
      const ids = `${field.getAttribute("aria-describedby") ?? ""} ${field.getAttribute("aria-errormessage") ?? ""}`;
      if (ids.split(/\s+/).some((id) => id && doc.getElementById(id)?.textContent?.trim())) return true;
    }
    for (const near of [el.previousElementSibling, el.nextElementSibling]) {
      if (near && !near.matches(NOT_REASONS) && !near.querySelector(FIELDS) && texts(near, NOT_REASONS).length) return true;
    }
    const fields = [...scope.querySelectorAll<HTMLInputElement>(FIELDS)].filter((field) => visible(field) && field.type !== "hidden");
    if (fields.length === 1 && fields[0]!.placeholder && fields[0]!.value?.trim() === "") return true;
    for (let box = el.parentElement; box && box !== scope && !box.querySelector(FIELDS); box = box.parentElement) {
      if (texts(box, NOT_REASONS).length) return true;
      for (const near of [box.previousElementSibling, box.nextElementSibling]) {
        if (near && !near.matches(NOT_REASONS) && !near.querySelector(FIELDS) && texts(near, NOT_REASONS).length) return true;
      }
    }
    return false;
  }

  private standing(all: Control[], text: string[]): Problem[] {
    const out: Problem[] = [];
    const say = (rule: string, where: string, message: string) => out.push({ rule, where, message });
    for (const message of this.errors) say("no-uncaught-error", message.slice(0, 80), message);
    for (const call of this.network.unknown) say("fake-api-knows-request", call.split("?")[0]!, `your api() returned nothing for ${call}`);
    const idle = this.network.waiting.length === 0;
    for (const control of all) {
      const { el, key, name, off } = control;
      if (!name && !off) say("control-has-name", key, `a screen reader cannot say what this is: ${el.outerHTML.replace(/<svg.*<\/svg>/s, "<svg/>").slice(0, 160)}`);
      if (off && idle && this.isMain(control) && this.touched.has(scopeOf(el)) && !el.closest("[aria-busy='true']") && !this.reasonFor(el)) {
        say("blocked-button-says-why", key, "the button is off and nothing near it says why");
      }
    }
    const last = this.network.started.at(-1);
    if (last && idle) {
      const stuck = minus(text, last.textBefore).find((item) => isBusy(item));
      const spinner = [...document.querySelectorAll("[aria-busy='true'],[role='progressbar']:not([aria-valuenow])")].some((item) => visible(item));
      if ((stuck || spinner) && this.settled) say("loading-ends", stuck ?? "a spinner", "every request is finished but the page still looks busy");
    }
    const page = { document, root: this.root, text, waiting: this.network.waiting };
    for (const [rule, check] of Object.entries(this.spec.rules ?? {})) {
      const message = check(page);
      if (message) say(rule, "the page", message);
    }
    return out;
  }

  private settled = false;

  async settle(action: Action) {
    this.settled = action.do === "wait" && action.ms >= 1000 && this.network.waiting.length === 0;
    if (this.settled && this.clock.timers() && this.standing([], texts(document.body)).some(({ rule }) => rule === "loading-ends")) {
      if (await this.later(() => this.network.waiting.length > 0, 5000, 10_000)) this.settled = false;
    }
  }

  snapshot(): Snapshot {
    const all = controls(document);
    const text = texts(document.body);
    const usable = all.filter((control) => !control.off);
    const lists = usable.filter(({ kind }) => kind === "list");
    const fields = usable.filter(({ kind, el }) => kind === "field" && !(el as HTMLInputElement).readOnly);
    const problems = [...this.steps, ...this.standing(all, text)]
      .map(({ rule, where, message }) => ({ rule, where: where.toWellFormed(), message: message.toWellFormed() }))
      .filter((problem) => this.counts(problem));
    return {
      clicks: alike(usable.filter(clickable)),
      fresh: usable.filter((control) => clickable(control) && this.fresh.has(control.key)).map(({ key }) => key),
      fields: fields.map(({ key, el, name }) => ({ key, values: valuesFor(el as HTMLInputElement, this.spec.values?.[name]) })),
      picks: lists.map(({ key, el }) => ({ key, values: [...(el as HTMLSelectElement).options].filter((o) => !o.disabled).slice(0, 6).map((o) => o.value) })),
      timers: this.clock.timers(),
      dialog: hasDialog(document),
      waiting: this.network.waiting.map(label),
      targets: this.network.waiting.map(targetOf),
      mains: all.filter((control) => this.isMain(control)).map(({ key }) => key),
      submits: all.filter(({ el, name }) => isSubmit(el) && !isBusy(name)).map(({ key }) => key),
      off: all.filter(({ off, kind, name, el }) => off && kind === "button" && name && !isBusy(name) && !el.closest("li,tr,[role='row'],[role='option']")).map(({ key }) => key),
      empty: usable.some(({ kind, el }) => (kind === "list" || (kind === "field" && !(el as HTMLInputElement).readOnly)) && isEmpty(el)),
      aim: null,
      race: this.race(),
      problems,
      text: text.join(" | ").slice(0, 2000).toWellFormed(),
    };
  }

  private counts({ rule, where }: Problem) {
    const id = `${rule}: ${where}`;
    if (this.known.has(id) || (this.only && !this.only.some((name) => name === rule || name === id))) return false;
    return !(this.spec.ignore ?? []).some((ignore) =>
      typeof ignore === "string" ? ignore === rule : ignore.rule === rule && (typeof ignore.where === "string" ? where.includes(ignore.where) : ignore.where.test(where)),
    );
  }
}

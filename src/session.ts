import { changesData, label, Network, type Call } from "./network.ts";
import { controls, hasDialog, inDialog, isEmpty, isSubmit, labelText, perform, scopeOf, texts, valuesFor, visible, type Control } from "./page.ts";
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
const BUSY = /^(loading|saving|sending|cargando|guardando|enviando)\b|(…|\.\.\.)$/i;

const minus = (list: string[], ...known: Iterable<string>[]) => {
  const all = new Set(known.flatMap((set) => [...set]));
  return list.filter((text) => !all.has(text));
};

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
}

export class Session {
  readonly network: Network;
  readonly root: HTMLElement;
  effects: string[] = [];
  private steps: Problem[] = [];
  private errors: string[] = [];
  private touched = new WeakSet<Element>();
  private marked = new Set<string>();
  private lastEdit = 0;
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
    this.swap(globalThis, "reportError", (error: unknown) => this.error(error));
    this.swap(globalThis, "open", effect("open", null));
    this.swap(globalThis, "alert", effect("alert"));
    this.swap(globalThis, "confirm", effect("confirm", true));
    this.swap(globalThis, "prompt", effect("prompt", "Ana"));
    this.swap(globalThis, "print", effect("print"));
    this.swap(Element.prototype, "scrollIntoView", effect("scroll"));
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
      const link = (event.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (link && link.getAttribute("href") !== "#") leave(event, "leave");
    });
    this.on("submit", (event) => leave(event, "send"));
    this.on("invalid", () => this.effects.push("bubble"), true);
    this.on("error", (event) => event.error && this.error(event.error));
  }

  private look(): Look {
    const values = [...document.querySelectorAll<HTMLInputElement>("input,select,textarea")].map((el) => `${el.value}|${el.checked}`);
    const { started, waiting } = this.network;
    return {
      html: [document.body.innerHTML, document.title, location.href, values, this.effects.length, started.length, waiting.length].join("\n"),
      text: texts(document.body),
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

  async act(action: Action) {
    this.steps = [];
    const before = this.look();
    const startedBefore = this.network.started.length;
    this.network.textNow = new Set(before.text);
    if (action.do === "wait") {
      await this.clock.advance(action.ms);
      return;
    }
    if (action.do === "answer all") {
      for (let left = this.network.waiting.length; left > 0 && this.network.waiting.length; left--) {
        await this.network.finish("answer", 0);
        await this.clock.pause();
      }
      return;
    }
    if (action.do === "answer" || action.do === "fail" || action.do === "cut") {
      const call = this.network.waiting[action.call];
      const older = this.newerAnswered(call);
      const done = await this.network.finish(action.do, action.call);
      await this.clock.pause();
      if (action.do !== "answer") await this.checkFailure(done, before);
      else if (older) this.checkLate(done, older, before);
      return;
    }
    const target = "on" in action ? controls(document).find((control) => control.key === action.on) : undefined;
    if (action.do !== "escape") this.network.by = "on" in action ? `${action.do === "type" || action.do === "pick" ? "use" : action.do} ${action.on}` : action.do;
    if (action.do !== "escape") this.network.turn++;
    if (action.do === "type" || action.do === "pick" || action.do === "fill") this.lastEdit = this.network.turn;
    const required = target ? this.requiredFor(target, action) : [];
    if (target) this.touched.add(scopeOf(target.el));
    if (action.do === "fill") for (const form of document.querySelectorAll("form,dialog,[role='dialog']")) this.touched.add(form);
    if (action.do === "fill") this.touched.add(document.body);
    const current = target && this.isCurrent(target.el);
    await perform({ document, pause: () => this.clock.pause(), values: this.spec.values }, action);
    await this.clock.pause();
    const fresh = this.network.started.slice(startedBefore);
    if (action.do === "double click") this.checkDouble(action.on, fresh);
    if (required.length) await this.checkRequired(required, fresh, before);
    if (action.do === "click" && target && !current) await this.checkClick(target, before);
  }

  private isCurrent(el: Element) {
    if (el.matches("[aria-selected='true'],[aria-pressed='true'],[aria-current]:not([aria-current='false']),[role='radio'][aria-checked='true'],input:checked[type='radio']")) return true;
    return el instanceof HTMLAnchorElement && el.href === location.href;
  }

  private async checkClick(target: Control, before: Look) {
    const waiting = this.network.waiting.length > 0;
    const changed = () => this.look().html !== before.html || (document.activeElement !== target.el && document.activeElement !== document.body && document.activeElement !== null);
    if (await this.later(changed, 1000)) this.alive.add(target.key);
    else if (!waiting && !this.quietClicks.has(target.key) && !this.quietClicks.has("*")) this.add("click-does-something", target.key, "a click changes nothing on the page");
  }

  private checkDouble(where: string, fresh: Call[]) {
    const sent = fresh.filter(changesData).map((call) => `${label(call)} ${JSON.stringify(call.body)}`);
    const twice = sent.find((item, index) => sent.indexOf(item) !== index);
    if (twice) this.add("double-click-sends-once", where, `a double click sends the same request twice: ${twice.slice(0, 200)}`);
  }

  private newerAnswered(call: Call | undefined): Call | undefined {
    if (!call || changesData(call) || !call.by.startsWith("use ")) return;
    return this.network.answered.find((other) => other.id > call.id && other.by === call.by && other.method === call.method && other.path === call.path && other.url !== call.url);
  }

  private race(): Snapshot["race"] {
    const { waiting, by } = this.network;
    const old = waiting.findIndex((call) => this.newerAnswered(call));
    if (old >= 0) return { again: null, call: old };
    const twins = waiting.filter((call) => call.by.startsWith("use ") && waiting.some((other) => other.id !== call.id && other.by === call.by && other.path === call.path && other.url !== call.url));
    if (twins.length) return { again: null, call: waiting.indexOf(twins.at(-1)!) };
    const typing = by.startsWith("use ") && waiting.some((call) => call.by === by && !changesData(call));
    return { again: typing ? by.slice(4) : null, call: null };
  }

  private checkLate(old: Call, newer: Call, before: Look) {
    const now = texts(document.body);
    if (now.join("\n") !== before.text.join("\n")) {
      this.add("late-answer-is-ignored", `${old.method} ${old.path}`, `the late answer to ${label(old)} replaced the answer to the newer ${label(newer)}`);
    }
  }

  private async checkFailure(call: Call, before: Look) {
    const attempts = this.network.started.length;
    const retried = () => this.network.started.slice(attempts).some((other) => other.method === call.method && other.path === call.path);
    const newer = () => this.network.started.some((other) => other.id > call.id && other.method === call.method && other.path === call.path);
    const said = () => {
      const now = texts(document.body);
      const fresh = minus(now, call.textBefore, before.text).filter((text) => !BUSY.test(text));
      for (const text of fresh) this.failureText.add(text);
      return fresh.length > 0 || now.some((text) => this.failureText.has(text)) || this.errors.length > 0 || this.effects.at(-1) === "alert";
    };
    const movedOn = /^(use |fill)/.test(call.by) && this.lastEdit > call.turn;
    if (!changesData(call) && (newer() || movedOn)) return void said();
    if (await this.later(() => said() || retried(), 1000, 10_000, 20_000)) return;
    this.add("failed-request-says-so", `${call.method} ${call.path}`, `${label(call)} failed and the page shows no message`);
  }

  private requiredFor(target: Control, action: Action): Control[] {
    const submits = action.do === "click" ? this.isMain(target) : action.do === "enter" && (target.el as HTMLInputElement).form !== null && target.el.tagName !== "TEXTAREA";
    if (!submits) return [];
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
    return `${el.className}|${el.getAttribute("style")}|${box?.className}|${box?.getAttribute("style")}|${box ? texts(box) : ""}`;
  }

  private async checkRequired(required: Control[], fresh: Call[], before: Look) {
    const sent = fresh.find(changesData);
    if (sent) {
      const first = required.find(({ el }) => isEmpty(el)) ?? required[0]!;
      this.add("required-field-is-marked", first.key, `${label(sent)} was sent while this required field is empty`);
      return;
    }
    const bubbled = () => this.effects.at(-1) === "bubble";
    const isMarked = ({ el, key, name }: Control) => {
      if (!el.isConnected || !visible(el) || bubbled()) return true;
      if (el.matches("[aria-invalid='true'],[data-invalid]")) return true;
      const plain = name.replace(/\W+$/, "").toLowerCase();
      const mentions = minus(texts(document.body), before.text).some((text) => plain && text.toLowerCase().includes(plain));
      if (mentions || this.styles.get(key) !== this.dressing(el)) this.marked.add(key);
      return this.marked.has(key);
    };
    await this.later(() => required.every(isMarked), 1000);
    for (const control of required) {
      if (!isMarked(control)) this.add("required-field-is-marked", control.key, "the form was not sent, but nothing marks this empty required field");
    }
  }

  private styles = new Map<string, string>();

  private seen = new Set<string>();
  private fresh = new Set<string>();

  remember() {
    this.styles.clear();
    const keys = controls(document).filter(clickable).map(({ key }) => key);
    const fresh = keys.filter((key) => !this.seen.has(key));
    if (this.seen.size === 0) this.fresh.clear();
    else if (fresh.length) this.fresh = new Set(fresh);
    this.seen = new Set(keys);
    for (const { el, key } of controls(document)) if (this.isRequired(el)) this.styles.set(key, this.dressing(el));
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
      const ids = `${field.getAttribute("aria-describedby") ?? ""} ${field.getAttribute("aria-errormessage") ?? ""}`;
      if (ids.split(/\s+/).some((id) => id && doc.getElementById(id)?.textContent?.trim())) return true;
    }
    for (const near of [el.previousElementSibling, el.nextElementSibling]) {
      if (near && !near.matches(NOT_REASONS) && !near.querySelector(FIELDS) && texts(near, NOT_REASONS).length) return true;
    }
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
      const stuck = minus(text, last.textBefore).find((item) => BUSY.test(item));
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
  }

  snapshot(): Snapshot {
    const all = controls(document);
    const text = texts(document.body);
    const usable = all.filter((control) => !control.off);
    const lists = usable.filter(({ kind }) => kind === "list");
    const fields = usable.filter(({ kind, el }) => kind === "field" && !(el as HTMLInputElement).readOnly);
    const problems = [...this.steps, ...this.standing(all, text)].filter((problem) => this.counts(problem));
    return {
      clicks: alike(usable.filter(clickable)),
      fresh: usable.filter((control) => clickable(control) && this.fresh.has(control.key)).map(({ key }) => key),
      fields: fields.map(({ key, el, name }) => ({ key, values: valuesFor(el as HTMLInputElement, this.spec.values?.[name]) })),
      picks: lists.map(({ key, el }) => ({ key, values: [...(el as HTMLSelectElement).options].filter((o) => !o.disabled).slice(0, 6).map((o) => o.value) })),
      timers: this.clock.timers(),
      dialog: hasDialog(document),
      waiting: this.network.waiting.map(label),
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

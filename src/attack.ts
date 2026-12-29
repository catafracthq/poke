import { changesData, type Call } from "./network.ts";
import type { Action, Snapshot } from "./types.ts";

export interface Route {
  steps: Action[];
  fields: { key: string; bad: string[] }[];
  dialog: boolean;
  changes: boolean;
}

export interface Memory {
  routes: Record<string, Route>;
  done: Record<string, number>;
  tries: Record<string, number>;
  clicks: Record<string, number>;
  mains: Record<string, boolean>;
  values: Record<string, boolean>;
  on: Record<string, boolean>;
  helps: Record<string, boolean>;
}

export const emptyMemory = (): Memory => ({ routes: {}, done: {}, tries: {}, clicks: {}, mains: {}, values: {}, on: {}, helps: {} });

type Move = Action | "fail it" | "cut it" | "press again" | "leave";

interface Plan {
  id: string;
  target: string;
  rank: number;
  moves: Move[];
  maybe?: "race" | "again";
}

const same = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);
const steady = (text: string) => [...text].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
const isPress = (action: Action) => action.do === "click" || action.do === "enter" || action.do === "double click";
const isInput = (action: Action) => ["fill", "type", "pick"].includes(action.do);
const isDamage = (action: Action) => ["fail", "cut", "double click"].includes(action.do);
const cost = (steps: Action[]) => steps.length + 10 * steps.filter(isDamage).length;

export const targetOf = ({ method, path, body }: Pick<Call, "method" | "path"> & { body?: any }) =>
  `${method} ${path
    .split("/")
    .map((part) => (/\d/.test(part) ? ":id" : part))
    .join("/")}${typeof body?.operationName === "string" ? ` ${body.operationName}` : ""}`;

const END: Move[] = [{ do: "answer all" }, { do: "wait", ms: 1000 }];

export function plansFor(target: string, { steps, fields, changes, dialog }: Route): Plan[] {
  const out: Plan[] = [];
  const add = (name: string, rank: number, ...moves: Move[]) => out.push({ id: `${target} | ${name}`, target, rank, moves: [...moves, ...END] });
  add("the server fails", 0, ...steps, "fail it", "press again");
  add("the connection drops", 3, ...steps, "cut it", "press again");
  if (!changes && steps.some((step) => ["type", "pick", "click"].includes(step.do))) out.push({ id: `${target} | the old answer arrives last`, target, rank: 1, moves: [...steps], maybe: "race" });
  if (!changes) return out;
  out.push({ id: `${target} | the server fails twice`, target, rank: 2, moves: [...steps, "fail it", "press again", "fail it", ...END], maybe: "again" });
  const at = steps.findLastIndex(isPress);
  if (at < 0) return out;
  const last = steps[at]!;
  const before = steps.slice(0, at);
  const after = steps.slice(at + 1);
  if (last.do !== "enter" && "on" in last) add("double click", 1, ...before, { do: "double click", on: last.on }, ...after);
  if (before.some(isInput)) add("nothing filled in", 2, ...before.filter((step) => !isInput(step)), last, ...after);
  add("press again while it is sending", 4, ...steps, { do: "wait", ms: 1000 }, "press again");
  if (dialog) add("leave while it is sending", 5, ...steps, "leave", "fail it");
  if (fields[0] && last.do !== "enter") add("send with Enter", 6, ...before, { do: "enter", on: fields[0].key }, ...after);
  fields.forEach(({ key, bad }, index) => {
    bad.forEach((value, turn) => add(`value ${turn + 1} in ${key}`, 7 + turn * 4 + index / 100, ...before, { do: "type", on: key, value }, last, ...after));
  });
  return out;
}

export const allPlans = (memory: Memory) => Object.entries(memory.routes).flatMap(([target, route]) => plansFor(target, route));

export const untried = (memory: Memory) => allPlans(memory).filter(({ id }) => !memory.done[id] && (memory.tries[id] ?? 0) < 3);

export function merge(all: Memory[]): Memory {
  const out = emptyMemory();
  for (const { routes, done, tries, clicks, ...flags } of all) {
    for (const [target, route] of Object.entries(routes)) {
      const old = out.routes[target];
      if (!old || cost(route.steps) < cost(old.steps)) out.routes[target] = route;
    }
    for (const [to, from] of [[out.done, done], [out.tries, tries], [out.clicks, clicks]] as const) {
      for (const [key, times] of Object.entries(from)) to[key] = Math.max(to[key] ?? 0, times);
    }
    for (const kind of ["mains", "values", "on", "helps"] as const) {
      for (const [key, yes] of Object.entries(flags[kind])) out[kind][key] = out[kind][key] || yes;
    }
  }
  return out;
}

export class Attacker {
  private runs = 0;
  private plan: Plan | null = null;
  private left: Move[] = [];
  private skipped = false;
  private started = new Map<string, number>();
  private met = new Set<string>();
  private path: Action[] = [];
  private filled = new Set<string>();
  private pressed = new Set<string>();
  private here = new Map<string, number>();
  private last: Snapshot | null = null;

  constructor(
    readonly memory: Memory,
    private seat: number,
    private names: string[] = [],
  ) {
    for (const name of names) memory.values[name] ??= false;
  }

  start(page: Snapshot, calls: Call[]) {
    this.path = [];
    this.filled.clear();
    this.pressed.clear();
    this.here.clear();
    this.last = page;
    this.meet(page);
    this.learn(calls, page);
    this.plan = this.runs++ % 3 === 0 ? null : this.choose();
    this.left = this.plan ? [...this.plan.moves] : [];
    this.skipped = false;
    this.met = new Set(page.clicks.flat());
    if (this.plan) this.started.set(this.plan.id, (this.started.get(this.plan.id) ?? 0) + 1);
  }

  private meet(page: Snapshot) {
    const { fields } = page;
    const { on } = this.memory;
    for (const key of page.off) on[key] ??= false;
    for (const group of page.clicks) for (const key of group) if (key in on) on[key] = true;
    for (const name of this.names) if (fields.some(({ key }) => key.startsWith(`field "${name.slice(0, 60)}"`))) this.memory.values[name] = true;
  }

  private choose(): Plan | null {
    const { done, tries, routes } = this.memory;
    const order = (plan: Plan) => [Math.max(done[plan.id] ?? 0, tries[plan.id] ?? 0, this.started.get(plan.id) ?? 0), plan.rank >= 7 ? 1 : 0, steady(plan.id) % 2 === this.seat % 2 ? 0 : 1, routes[plan.target]!.changes ? 0 : 1, plan.rank];
    let best: Plan | null = null;
    let top: number[] = [];
    for (const plan of allPlans(this.memory)) {
      const score = order(plan);
      const at = score.findIndex((value, index) => value !== top[index]);
      if (!best || (at >= 0 && score[at]! < top[at]!)) [best, top] = [plan, score];
    }
    return best;
  }

  private learn(calls: Call[], before: Snapshot) {
    for (const call of calls) {
      const target = targetOf(call);
      const old = this.memory.routes[target];
      if (old && cost(old.steps) <= cost(this.path)) continue;
      const fields = before.fields.map(({ key, values }) => ({ key, bad: values.slice(1) }));
      this.memory.routes[target] = { steps: [...this.path], fields, changes: changesData(call), dialog: before.dialog };
    }
  }

  saw(action: Action, page: Snapshot, calls: Call[]) {
    const before = this.last!;
    this.path.push(action);
    this.last = page;
    this.meet(page);
    this.learn(calls, before);
    if ("on" in action && isPress(action)) {
      this.here.set(action.on, (this.here.get(action.on) ?? 0) + 1);
      this.memory.clicks[action.on] = (this.memory.clicks[action.on] ?? 0) + 1;
      if (before.mains.includes(action.on)) this.pressed.add(action.on);
    }
    if (action.do === "click" && !action.on.startsWith("link")) {
      const known = new Set([...before.fields, ...before.picks].map(({ key }) => key));
      const field = [...page.fields, ...page.picks].some(({ key }) => !known.has(key));
      if (field || before.off.some((key) => page.clicks.some((group) => group.includes(key)))) this.memory.helps[action.on] = true;
    }
    const met = page.clicks.flat().filter((key) => !this.met.has(key));
    for (const key of met) this.met.add(key);
    if (action.do === "click" && !action.on.startsWith("link") && met.length) this.memory.helps[action.on] = true;
    const ticked = action.do === "click" && action.on.startsWith("box");
    if (met.length) this.here.clear();
    if (ticked) for (const key of [...this.here.keys()]) if (!key.startsWith("box")) this.here.delete(key);
    if (action.do === "click" && page.submits.join() !== before.submits.join() && before.submits.includes(action.on)) this.memory.mains[action.on] = true;
    if (isInput(action) || ticked) this.pressed.clear();
    if (action.do === "fill") this.filled.add(this.formOf(before));
    for (const key of page.submits) this.memory.mains[key] ??= false;
    for (const call of calls) for (const key of Object.keys(this.memory.mains)) if (call.by.endsWith(key)) this.memory.mains[key] = true;
  }

  private formOf = ({ fields, picks }: Snapshot) => [...fields, ...picks].map(({ key }) => key).join("|");

  aim(page: Snapshot, options: Action[]): { action: Action; sure: boolean } | null {
    while (this.plan && this.left.length) {
      const move = this.left.shift()!;
      const action = this.resolve(move, page);
      const found = action && options.find((option) => same(option, action));
      const refused = action && "on" in action && page.off.includes(action.on);
      if (!found && !refused && move !== "press again" && !END.includes(move)) this.skipped = true;
      if (!this.left.length) this.finish();
      if (found) return { action: found, sure: true };
    }
    const action = this.scout(page);
    const found = action && options.find((option) => same(option, action));
    return found ? { action: found, sure: false } : null;
  }

  finish() {
    if (!this.plan) return;
    const { id, maybe } = this.plan;
    if (this.left.length <= END.length) this.memory.tries[id] = (this.memory.tries[id] ?? 0) + 1;
    if (maybe === "race") return;
    if (!this.skipped && this.left.length <= END.length) this.memory.done[this.plan.id] = (this.memory.done[this.plan.id] ?? 0) + 1;
    this.plan = null;
  }

  private resolve(move: Move, page: Snapshot): Action | null {
    if (typeof move !== "string") return move;
    const { target } = this.plan!;
    if (move === "fail it" || move === "cut it") {
      const call = page.targets.lastIndexOf(target);
      return call < 0 ? null : { do: move === "fail it" ? "fail" : "cut", call };
    }
    if (move === "leave") return page.dialog ? { do: "escape" } : null;
    return this.memory.routes[target]?.steps.findLast((step) => step.do === "click" || step.do === "enter") ?? null;
  }

  private scout(page: Snapshot): Action | null {
    const { race } = page;
    if (race.call !== null) {
      const id = `${page.targets[race.call]} | the old answer arrives last`;
      this.memory.done[id] = (this.memory.done[id] ?? 0) + 1;
      return { do: "answer", call: race.call };
    }
    const last = this.path.at(-1);
    const typing = last && "value" in last && page.timers > 0;
    if (race.again?.startsWith("click ")) {
      const key = race.again.slice(6);
      const kind = key.split('"')[0]!;
      const next = page.clicks.flat().find((item) => item !== key && item.startsWith(kind) && !this.path.some((step) => "on" in step && step.on === item));
      if (this.plan?.maybe === "race" && next) return { do: "click", on: next };
    } else if (race.again && !typing) {
      const { values = [] } = [...page.fields, ...page.picks].find(({ key }) => key === race.again) ?? {};
      const typed = this.path.filter((step) => "value" in step && step.on === race.again).map((step) => (step as { value: string }).value);
      const value = values.find((item) => item.trim() && !typed.includes(item));
      if (value) return { do: race.again.startsWith("list") ? "pick" : "type", on: race.again, value };
    }
    if (typing) return { do: "wait", ms: 1000 };
    if (page.waiting.length) return { do: "answer all" };
    const box = page.mains.length ? undefined : page.fields.find(({ key }) => !this.path.some((step) => "value" in step && step.on === key));
    if (box?.values[0]) return { do: "type", on: box.key, value: box.values[0] };
    if (page.empty && !this.filled.has(this.formOf(page))) return { do: "fill", except: null };
    const main = page.mains.find((key) => !this.pressed.has(key) && page.clicks.some((group) => group.includes(key)));
    if (main && (page.fields.length || page.picks.length)) return { do: "click", on: main };
    const groups = page.clicks.filter((group) => group.length);
    if (!groups.length) return page.timers ? { do: "wait", ms: 1000 } : null;
    const { clicks, helps } = this.memory;
    const sum = (keys: string[], count: (key: string) => number) => keys.reduce((total, key) => total + count(key), 0);
    const here = (key: string) => this.here.get(key) ?? 0;
    const pull = (key: string) => (here(key) ? 0 : (helps[key] ? 6 : 0) + (page.fresh.includes(key) ? (page.off.length ? 6 : 3) : 0));
    const score = (keys: string[]) => 2 * Math.log2(1 + sum(keys, (key) => clicks[key] ?? 0)) + 5 * sum(keys, here) - Math.max(...keys.map(pull));
    const least = <T>(items: T[], of: (item: T) => number) => items.reduce((a, b) => (of(b) < of(a) ? b : a));
    return { do: "click", on: least(least(groups, score), (key) => score([key])) };
  }
}

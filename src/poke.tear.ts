import { appendFileSync } from "node:fs";
import { assert, choice, g, generated, host, test } from "@anomaly/tear/mbt";
import { openDom, stubModules } from "./dom.ts";
import { fileAt, findConfig, loadPoke, moduleFiles } from "./load.ts";
import { RULES, Session } from "./session.ts";
import type { Action, FieldInfo, Snapshot } from "./types.ts";

const env = (name: string) => process.env[name] || undefined;
const file = env("POKE_FILE")!;
const trace = env("POKE_TRACE");
const list = (name: string) => JSON.parse(env(name) ?? "null") as string[] | null;

const { dir, config } = await findConfig(file);
Object.assign(process.env, config.env);
await openDom("https://app.test/");
stubModules(moduleFiles(dir, config));
if (config.setup) await import(fileAt(dir, config.setup));
const spec = await loadPoke(file);
const only = list("POKE_RULES");
const names = [...RULES, ...Object.keys(spec.rules ?? {})];
const wrong = only?.find((item) => !names.some((name) => item === name || item.startsWith(`${name}: `)));
if (wrong) throw new Error(`unknown rule ${wrong}`);
const known = new Set(list("POKE_KNOWN") ?? []);
const alive = new Set(list("POKE_ALIVE") ?? []);

let session: Session | undefined;
const rejected = (error: unknown) => session?.error(error);
process.on("uncaughtException", (error) => session?.error(error));

interface App {
  session: Session;
  steps: { action: Action; clicks: string[]; text: string }[];
}

const tick = () => new Promise<void>((done) => setImmediate(done));
const pause = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

const ui = host<App, Action, null, Snapshot>({
  clock: "virtual",
  async open(ctx) {
    const clock = {
      pause,
      timers: () => ctx.clock!.pendingTimers().length,
      async advance(ms: number) {
        await ctx.clock!.advanceMs(ms);
        await pause();
      },
    };
    process.removeAllListeners("unhandledRejection").on("unhandledRejection", rejected);
    session = new Session(spec, clock, alive, only, known);
    await session.open(ctx.bug);
    session.remember();
    return { session, steps: [] };
  },
  async act(app, action) {
    await app.session.act(action);
    await app.session.settle(action);
    app.session.remember();
    if (trace) {
      const { clicks, text } = app.session.snapshot();
      app.steps.push({ action, clicks: clicks.flat(), text });
    }
    return null;
  },
  observe: (app) => app.session.snapshot(),
  async close(app) {
    if (trace) appendFileSync(trace, `${JSON.stringify({ alive: [...app.session.alive], steps: app.steps })}\n`);
    await app.session.close();
    session = undefined;
  },
});

const pairs = (items: FieldInfo[]) => items.flatMap(({ key, values }) => values.map((value) => ({ on: key, value })));

function choices(page: Snapshot) {
  const out = [generated("wait", g.object({ do: "wait" as const, ms: g.element([300, 1000, 5000]) }), page.timers ? (page.race.again ? 40 : 8) : 1)];
  const add = (item: any) => void out.push(item);
  const anyClick = page.clicks.length ? g.oneOf(...page.clicks.map((group) => g.element(group))) : null;
  if (anyClick) add(generated("click", g.object({ do: "click" as const, on: anyClick }), 7));
  if (page.fields.length) {
    const keys = page.fields.map(({ key }) => key);
    const typing = pairs(page.fields).map((pair) => ({ do: "type" as const, ...pair }));
    add(generated("type", g.element(typing), 6));
    add(generated("fill", g.object({ do: "fill" as const, except: g.element([null, ...keys]) }), 3));
    add(generated("enter", g.object({ do: "enter" as const, on: g.element(keys) }), 1));
  }
  if (page.picks.length) add(generated("pick", g.element(pairs(page.picks).map((pair) => ({ do: "pick" as const, ...pair }))), 3));
  if (anyClick) add(generated("double", g.object({ do: "double click" as const, on: anyClick }), 2));
  if (page.fresh.length) add(generated("click new", g.object({ do: "click" as const, on: g.element(page.fresh) }), 7));
  if (page.waiting.length) {
    const last = page.waiting.length - 1;
    const call = g.int(0, last);
    add(choice({ do: "answer all" as const }, 6));
    add(generated("answer", g.object({ do: "answer" as const, call: g.oneOf(g.constant(last), call) }), 5));
    add(generated("fail", g.object({ do: "fail" as const, call }), 2));
    add(generated("cut", g.object({ do: "cut" as const, call }), 1));
  }
  const again = pairs([...page.fields, ...page.picks].filter(({ key }) => key === page.race.again));
  if (again.length && !page.timers) {
    const how = page.race.again!.startsWith("list") ? ("pick" as const) : ("type" as const);
    add(generated("type again", g.element(again.map((pair) => ({ do: how, ...pair }))), 20));
  }
  if (page.race.call !== null) add(choice({ do: "answer" as const, call: page.race.call }, 40));
  if (page.dialog) add(choice({ do: "escape" as const }, 1));
  return out;
}

export default test<Action, undefined, { ui: typeof ui }>({
  id: spec.id,
  maxSteps: spec.maxSteps ?? 16,
  ...(spec.bug ? { bug: spec.bug } : {}),
  hosts: { ui },
  choices: (w) => choices(w.snapshots.ui) as any,
  act: (w, action) => void w.hosts.ui.send(action),
  check(w) {
    const { problems } = w.snapshots.ui;
    const [problem] = problems;
    if (problem) assert(false, `${problem.rule}: ${problem.where}`, JSON.stringify(problems));
  },
});

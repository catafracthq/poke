import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { assert, choice, host, test } from "@anomaly/tear/mbt";
import { Attacker, emptyMemory, type Memory } from "./attack.ts";
import { openDom, stubModules } from "./dom.ts";
import { fileAt, findConfig, loadPoke, moduleFiles } from "./load.ts";
import { RULES, Session } from "./session.ts";
import { offers } from "./offers.ts";
import type { Action, Snapshot } from "./types.ts";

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

const memoryFile = env("POKE_MEMORY");
const memory: Memory = memoryFile ? JSON.parse(readFileSync(memoryFile, "utf8")) : emptyMemory();
const attacker = new Attacker(memory, Number(env("POKE_SEAT") ?? 0), Object.keys(spec.values ?? {}));

let session: Session | undefined;
const rejected = (error: unknown) => session?.error(error);
process.on("uncaughtException", (error) => session?.error(error));

interface App {
  session: Session;
  page: Snapshot;
  heard: number;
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
    const page = session.snapshot();
    const { started } = session.network;
    attacker.start(page, started);
    page.aim = attacker.aim(page, offers(page).map(([action]) => action));
    return { session, page, heard: started.length, steps: [] };
  },
  async act(app, action) {
    await app.session.act(action);
    await app.session.settle(action);
    app.session.remember();
    const page = app.session.snapshot();
    const { started } = app.session.network;
    attacker.saw(action, page, started.slice(app.heard));
    app.heard = started.length;
    page.aim = attacker.aim(page, offers(page).map(([option]) => option));
    app.page = page;
    if (trace) {
      const { clicks, text } = page;
      app.steps.push({ action, clicks: clicks.flat(), text });
    }
    return null;
  },
  observe: (app) => app.page,
  async close(app) {
    attacker.finish();
    if (trace) writeFileSync(`${trace}.memory`, JSON.stringify(memory));
    if (trace) appendFileSync(trace, `${JSON.stringify({ alive: [...app.session.alive], steps: app.steps })}\n`);
    await app.session.close();
    session = undefined;
  },
});

export default test<Action, undefined, { ui: typeof ui }>({
  id: spec.id,
  maxSteps: Math.max(spec.maxSteps ?? 16, Number(env("POKE_STEPS") ?? 0)),
  ...(spec.bug ? { bug: spec.bug } : {}),
  hosts: { ui },
  choices(w) {
    const page = w.snapshots.ui;
    const all = offers(page);
    const total = all.reduce((sum, [, weight]) => sum + weight, 0);
    const aim = page.aim && JSON.stringify(page.aim.action);
    return all.map(([action, weight]) => choice(action, JSON.stringify(action) === aim ? total * (page.aim!.sure ? 1000 : 6) : weight));
  },
  act: (w, action) => void w.hosts.ui.send(action),
  check(w) {
    const { problems } = w.snapshots.ui;
    const [problem] = problems;
    if (problem) assert(false, `${problem.rule}: ${problem.where}`, JSON.stringify(problems));
  },
});

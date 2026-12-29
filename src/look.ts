import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { chromium, type Page } from "playwright-core";
import { ask, findClaude, type Defect, type Picture } from "./ask.ts";
import { fileAt, findConfig, moduleFiles } from "./load.ts";
import { survey, type Trace } from "./run.ts";
import type { Action, PokeConfig } from "./types.ts";
import { words } from "./words.ts";

export interface LookOptions {
  states: number;
  ai: boolean;
  model: string;
  out: string;
  bug?: string;
  plantBug?: boolean;
}

export interface LookReport {
  target: string;
  pictures: Picture[];
  measured: { problem: string; pictures: string[] }[];
  skipped: { size: string; steps: string[]; reason: string }[];
  errors: { problem: string; pictures: string[] }[];
  failed: string[];
  problems: (Omit<Defect, "pictures"> & { pictures: string[] })[] | null;
  ms: number;
}

const SIZES = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 844 },
];
const ORIGIN = "https://app.test";

export function pickStates(traces: Trace[], count: number): Action[][] {
  const paths = traces.flatMap(({ steps }) =>
    steps.map((step, index) => ({
      actions: steps.slice(0, index + 1).map(({ action }) => action),
      units: new Set([...step.text.split(" | "), ...step.clicks].map((unit) => unit.replace(/\d+/g, "0"))),
    })),
  );
  const seen = new Set<string>();
  const out: Action[][] = [[]];
  while (out.length < count) {
    let best: (typeof paths)[number] | undefined;
    let top = 0;
    for (const path of paths) {
      const score = [...path.units].filter((unit) => !seen.has(unit)).length / (2 + path.actions.length);
      if (score > top) [best, top] = [path, score];
    }
    if (!best) break;
    for (const unit of best.units) seen.add(unit);
    out.push(best.actions);
  }
  return out;
}

function findChrome(config: PokeConfig): string {
  const caches: Partial<Record<NodeJS.Platform, string>> = { darwin: "Library/Caches/ms-playwright", win32: "AppData/Local/ms-playwright" };
  const cache = join(homedir(), caches[process.platform] ?? ".cache/ms-playwright");
  const cached = existsSync(cache) ? [...new Bun.Glob("chromium*/*/{chrome,chrome-headless-shell,headless_shell}{,.exe}").scanSync({ cwd: cache, absolute: true })].sort().reverse() : [];
  const found = [
    config.look?.chrome,
    process.env.POKE_CHROME,
    chromium.executablePath(),
    ...cached,
    ...["google-chrome", "chromium", "chromium-browser"].map((name) => Bun.which(name)),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ...["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"].flatMap((path) =>
      [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].flatMap((root) => (root ? [join(root, path)] : [])),
    ),
  ].find((path) => path && existsSync(path));
  if (!found) throw new Error("poke look needs Chromium: run `bunx playwright install chromium`, or set POKE_CHROME");
  return found;
}

async function bundle(file: string, dir: string, config: PokeConfig, bug: string | undefined, plantBug: boolean) {
  const work = mkdtempSync(join(tmpdir(), "poke-look-"));
  try {
    const entry = join(work, "entry.ts");
    const env = join(work, "env.ts");
    const css = (config.look?.css ?? []).map((path) => `import ${JSON.stringify(resolve(dir, path))};`);
    writeFileSync(env, `import { holdFetch } from ${JSON.stringify(join(import.meta.dir, "network.ts"))};\nholdFetch();\n(globalThis as any).process ??= { env: ${JSON.stringify(config.env ?? {})} };`);
    writeFileSync(
      entry,
      [
        `import "./env.ts";`,
        ...css,
        ...(config.setup ? [`import ${JSON.stringify(fileAt(dir, config.setup))};`] : []),
        `import spec from ${JSON.stringify(file)};`,
        `import { start } from ${JSON.stringify(join(import.meta.dir, "browser.ts"))};`,
        `start(spec, ${bug ? JSON.stringify(bug) : plantBug ? "spec.bug" : "undefined"});`,
      ].join("\n"),
    );
    const files = moduleFiles(dir, config);
    const define = Object.fromEntries(Object.entries({ NODE_ENV: "development", ...config.env }).map(([name, value]) => [`process.env.${name}`, JSON.stringify(value)]));
    const result = await Bun.build({
      entrypoints: [entry],
      target: "browser",
      define,
      throw: false,
      plugins: [
        {
          name: "poke",
          setup: (build) => {
            build.onResolve({ filter: /.*/ }, ({ path }) => (files[path] ? { path: files[path] } : undefined));
          },
        },
        ...((config.look?.plugins ?? []) as Bun.BunPlugin[]),
      ],
    });
    if (!result.success) throw new Error(`Could not bundle ${file}:\n${result.logs.join("\n")}`);
    const text = async (end: string) => (await Promise.all(result.outputs.filter(({ path }) => path.endsWith(end)).map((output) => output.text()))).join("\n");
    const extra = result.outputs.filter(({ kind, path }) => kind === "asset" && !path.endsWith(".css"));
    const assets = new Map(await Promise.all(extra.map(async (output) => [basename(output.path), { contentType: output.type, body: Buffer.from(await output.arrayBuffer()) }] as const)));
    return { js: await text(".js"), css: await text(".css"), assets };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function measureBundle() {
  const { success, outputs, logs } = await Bun.build({ entrypoints: [join(import.meta.dir, "measure-page.ts")], target: "browser", format: "iife", throw: false });
  if (!success) throw new Error(logs.join("\n"));
  return outputs[0]!.text();
}

async function shoot(page: Page, file: string) {
  await page.waitForTimeout(300);
  const take = () => page.screenshot({ path: file, fullPage: true, animations: "disabled" });
  await take().catch(() => page.waitForTimeout(500).then(take)).catch(() => page.waitForTimeout(2000).then(take));
}

export async function look(target: string, options: LookOptions): Promise<LookReport> {
  const start = performance.now();
  const isUrl = /^https?:\/\//.test(target);
  const file = resolve(target);
  if (!isUrl && !existsSync(file)) throw new Error(`${target} does not exist`);
  if (options.ai) findClaude();
  const { dir, config } = isUrl ? { dir: process.cwd(), config: {} as PokeConfig } : await findConfig(file);
  const code = isUrl ? null : await bundle(file, dir, config, options.bug, options.plantBug ?? false);
  const paths = isUrl ? [[]] : pickStates(await survey(file, options), options.states);
  mkdirSync(options.out, { recursive: true });
  const pictures: Picture[] = [];
  const hidden = new Map<string, string[]>();
  const crashed = new Map<string, string[]>();
  const skipped: LookReport["skipped"] = [];
  const failed: string[] = [];
  const note = (map: Map<string, string[]>, items: string[], path: string) => items.forEach((item) => map.set(item, [...(map.get(item) ?? []), path]));
  const measuring = code ? "" : await measureBundle();
  const browser = await chromium.launch({ executablePath: findChrome(config) });
  try {
    for (const { name, width, height } of SIZES) {
      for (const [index, actions] of paths.entries()) {
        const context = await browser.newContext({ viewport: { width, height } });
        const steps: string[] = [];
        const errors = new Set<string>();
        try {
          const page = await context.newPage();
          let opened = false;
          const broke = new Promise<never>((_, reject) =>
            page.on("pageerror", (error) => {
              if (error.name !== "AbortError") errors.add(`${error.name}: ${error.message}`);
              reject(error);
            }),
          );
          broke.catch(() => {});
          if (code) {
            await page.route("**/*", (route) => {
              const { pathname } = new URL(route.request().url());
              if (route.request().isNavigationRequest()) {
                if (opened) return route.fulfill({ status: 204 });
                opened = true;
                return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/poke.css"><body><script type="module" src="/poke.js"></script>` });
              }
              if (pathname === "/poke.js") return route.fulfill({ contentType: "text/javascript", body: code.js });
              if (pathname === "/poke.css") return route.fulfill({ contentType: "text/css", body: code.css });
              const asset = code.assets.get(basename(pathname));
              if (asset) return route.fulfill(asset);
              return route.abort();
            });
            await page.clock.install();
            await page.goto(`${ORIGIN}/`);
            await Promise.race([page.waitForFunction("window.poke", undefined, { timeout: 15_000 }), broke]);
            await page.evaluate("window.poke.open()");
            for (const action of actions) {
              if (action.do === "wait") await page.clock.runFor(action.ms);
              else await page.evaluate((item) => (window as any).poke.act(item), action);
              steps.push(words(action));
            }
          } else {
            await page.goto(target, { waitUntil: "load" });
          }
          const path = join(options.out, `${index + 1}-${name}.png`);
          await shoot(page, path);
          note(hidden, (await page.evaluate(code ? "window.poke.measure()" : `${measuring};window.pokeMeasure()`)) as string[], path);
          if (code) {
            for (const text of (await page.evaluate("window.poke.errors()")) as string[]) errors.add(text);
            note(crashed, [...errors], path);
          }
          pictures.push({ file: path, size: `${name}, ${width} pixels wide`, steps });
        } catch (error) {
          if (!code || !actions.length) throw error;
          skipped.push({ size: name, steps: [...steps, words(actions[steps.length] ?? actions.at(-1)!)], reason: (error as Error).message.split("\n")[0]!.replace(/^evaluate: (Error: )?/, "") });
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
  let problems: LookReport["problems"] = null;
  if (options.ai) {
    const groups = SIZES.map(({ name }) => pictures.filter(({ size }) => size.startsWith(name))).flatMap((group) =>
      Array.from({ length: Math.ceil(group.length / 4) }, (_, index) => group.slice(index * 4, index * 4 + 4)),
    );
    problems = [];
    for (let at = 0; at < groups.length; at += 2) {
      const answers = await Promise.all(
        groups.slice(at, at + 2).map(async (group) => {
          const found = await ask(group, options.model).catch((error: Error) => void failed.push(error.message));
          return { group, found: found ?? [] };
        }),
      );
      for (const { group, found } of answers) {
        for (const item of found) problems.push({ ...item, pictures: item.pictures.flatMap((number) => group[number - 1]?.file ?? []) });
      }
    }
  }
  const measured = [...hidden].map(([problem, files]) => ({ problem, pictures: files }));
  const errors = [...crashed].map(([problem, files]) => ({ problem, pictures: files }));
  return { target, pictures, measured, skipped, errors, failed, problems, ms: Math.round(performance.now() - start) };
}

export function showLook({ target, pictures, measured, skipped, errors, failed, problems, ms }: LookReport): string {
  const near = (path: string) => relative(process.cwd(), path);
  const lines = [`LOOK ${target}: ${pictures.length} pictures, ${(ms / 1000).toFixed(1)} s`, ""];
  for (const { file, steps } of pictures) lines.push(`  ${near(file)}  ${steps.join(", ") || "open the page"}`);
  lines.push("");
  for (const { size, steps, reason } of skipped) lines.push(`Skipped on ${size}: ${steps.join(", ")}`, `   ${reason}`);
  for (const item of errors) lines.push(`Error in the page: ${item.problem}`, `   see ${item.pictures.map(near).join(", ")}`);
  for (const item of measured) lines.push(`Measured: ${item.problem}`, `   see ${item.pictures.map(near).join(", ")}`);
  if (skipped.length + errors.length + measured.length) lines.push("");
  if (!problems) return lines.join("\n");
  for (const text of new Set(failed)) lines.push(text);
  if (!problems.length && !failed.length) lines.push("Claude sees nothing broken.");
  problems.forEach((item, index) => {
    lines.push(`${index + 1}. [${item.severity}] ${item.element}: ${item.problem}`, `   see ${item.pictures.map(near).join(", ")}`);
  });
  return lines.join("\n");
}

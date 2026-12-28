import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { chromium, type Page } from "playwright-core";
import { ask, type Defect, type Picture } from "./ask.ts";
import { findConfig, moduleFiles } from "./load.ts";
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
  problems: (Omit<Defect, "pictures"> & { pictures: string[] })[] | null;
  ms: number;
}

const SIZES = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 844 },
];
const ORIGIN = "http://app.test";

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
  const cache = join(homedir(), process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright");
  const cached = existsSync(cache) ? [...new Bun.Glob("chromium*/*/{chrome,chrome-headless-shell,headless_shell}").scanSync({ cwd: cache, absolute: true })].sort().reverse() : [];
  const found = [
    config.look?.chrome,
    process.env.POKE_CHROME,
    chromium.executablePath(),
    ...cached,
    ...["google-chrome", "chromium", "chromium-browser"].map((name) => Bun.which(name)),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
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
    writeFileSync(env, `(globalThis as any).process ??= { env: ${JSON.stringify(config.env ?? {})} };`);
    writeFileSync(
      entry,
      [
        `import "./env.ts";`,
        ...css,
        ...(config.setup ? [`import ${JSON.stringify(Bun.resolveSync(config.setup, dir))};`] : []),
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
    return { js: await text(".js"), css: await text(".css") };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function shoot(page: Page, file: string) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
}

export async function look(target: string, options: LookOptions): Promise<LookReport> {
  const start = performance.now();
  const isUrl = /^https?:\/\//.test(target);
  const file = resolve(target);
  if (!isUrl && !existsSync(file)) throw new Error(`${target} does not exist`);
  const { dir, config } = isUrl ? { dir: process.cwd(), config: {} as PokeConfig } : await findConfig(file);
  const code = isUrl ? null : await bundle(file, dir, config, options.bug, options.plantBug ?? false);
  const paths = isUrl ? [[]] : pickStates(await survey(file, options), options.states);
  mkdirSync(options.out, { recursive: true });
  const pictures: Picture[] = [];
  const hidden = new Map<string, string[]>();
  const browser = await chromium.launch({ executablePath: findChrome(config) });
  try {
    for (const { name, width, height } of SIZES) {
      for (const [index, actions] of paths.entries()) {
        const context = await browser.newContext({ viewport: { width, height } });
        try {
          const page = await context.newPage();
          const steps: string[] = [];
          if (code) {
            await page.route("**/*", (route) => {
              const { pathname } = new URL(route.request().url());
              if (route.request().isNavigationRequest()) {
                return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/poke.css"><body><script type="module" src="/poke.js"></script>` });
              }
              if (pathname === "/poke.js") return route.fulfill({ contentType: "text/javascript", body: code.js });
              if (pathname === "/poke.css") return route.fulfill({ contentType: "text/css", body: code.css });
              return route.abort();
            });
            await page.goto(`${ORIGIN}/`);
            await page.waitForFunction("window.poke", undefined, { timeout: 15_000 });
            await page.evaluate("window.poke.open()");
            for (const action of actions) {
              await page.evaluate((item) => (window as any).poke.act(item), action);
              steps.push(words(action));
            }
          } else {
            await page.goto(target, { waitUntil: "load" });
          }
          const path = join(options.out, `${index + 1}-${name}.png`);
          await shoot(page, path);
          if (code) for (const text of (await page.evaluate("window.poke.measure()")) as string[]) hidden.set(text, [...(hidden.get(text) ?? []), path]);
          pictures.push({ file: path, size: `${name}, ${width} pixels wide`, steps });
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
      const answers = await Promise.all(groups.slice(at, at + 2).map(async (group) => ({ group, found: await ask(group, options.model) })));
      for (const { group, found } of answers) {
        for (const item of found) problems.push({ ...item, pictures: item.pictures.flatMap((number) => group[number - 1]?.file ?? []) });
      }
    }
  }
  const measured = [...hidden].map(([problem, files]) => ({ problem, pictures: files }));
  return { target, pictures, measured, problems, ms: Math.round(performance.now() - start) };
}

export function showLook({ target, pictures, measured, problems, ms }: LookReport): string {
  const near = (path: string) => relative(process.cwd(), path);
  const lines = [`LOOK ${target}: ${pictures.length} pictures, ${(ms / 1000).toFixed(1)} s`, ""];
  for (const { file, steps } of pictures) lines.push(`  ${near(file)}  ${steps.join(", ") || "open the page"}`);
  lines.push("");
  for (const item of measured) lines.push(`Measured: ${item.problem}`, `   see ${item.pictures.map(near).join(", ")}`);
  if (measured.length) lines.push("");
  if (!problems) return lines.join("\n");
  if (!problems.length) lines.push("Claude sees nothing broken.");
  problems.forEach((item, index) => {
    lines.push(`${index + 1}. [${item.severity}] ${item.element}: ${item.problem}`, `   see ${item.pictures.map(near).join(", ")}`);
  });
  return lines.join("\n");
}

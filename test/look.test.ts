import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { ask } from "../src/ask.ts";
import { look, pickStates, showLook } from "../src/look.ts";

const dir = mkdtempSync(join(tmpdir(), "poke-test-"));
const path = process.env.PATH;
afterAll(() => {
  process.env.PATH = path;
  rmSync(dir, { recursive: true, force: true });
});

const signup = join(import.meta.dir, "../examples/signup/signup.poke.tsx");
const run = (name: string, bug?: string) => look(signup, { states: 2, ai: false, model: "", out: join(dir, name), bug });

test("the states with the most new things come first, by the shortest way", () => {
  const step = (on: string, text: string) => ({ action: { do: "click" as const, on }, clicks: [], text });
  const traces = [{ alive: [], steps: [step("a", "one"), step("b", "one | two | three | four")] }, { alive: [], steps: [step("c", "one | two | three | four")] }];
  expect(pickStates(traces, 3)).toEqual([[], [{ do: "click", on: "c" }]]);
});

test("a healthy page measures clean and gives pictures", async () => {
  const report = await run("clean");
  expect(report.measured).toEqual([]);
  expect(report.pictures.length).toBe(4);
  expect(report.pictures.every(({ file }) => existsSync(file))).toBe(true);
}, 60_000);

test("text behind a button is measured", async () => {
  const report = await run("overlap", "overlap");
  expect(report.measured.map(({ problem }) => problem)).toContain('"Write a real email." is hidden behind "Save"');
}, 60_000);

test("a wrong field that looks normal is measured", async () => {
  const report = await run("plain", "plain");
  expect(report.measured.map(({ problem }) => problem)).toContain('field "Name" has a mistake but looks like any other field');
}, 60_000);

function fakeClaude(script: string) {
  const code = join(dir, "claude.mjs");
  writeFileSync(code, `import { writeFileSync } from "node:fs";\nfor await (const _ of process.stdin);\n${script}`);
  const file = join(dir, process.platform === "win32" ? "claude.cmd" : "claude");
  writeFileSync(file, process.platform === "win32" ? `@echo off\r\n"%_prog%"  "%dp0%\\claude.mjs" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${code}" "$@"\n`);
  chmodSync(file, 0o755);
  process.env.PATH = `${dir}${delimiter}${path}`;
}

test("the review runs on the login, never on an API key", async () => {
  process.env.ANTHROPIC_API_KEY = "not-a-key";
  const answer = JSON.stringify({ type: "result", structured_output: { problems: [] } });
  fakeClaude(`writeFileSync(${JSON.stringify(join(dir, "seen"))}, JSON.stringify({ key: process.env.ANTHROPIC_API_KEY, args: process.argv.slice(2) })); console.log(${JSON.stringify(answer)});`);
  expect(await ask([], "claude-haiku-5-5")).toEqual([]);
  delete process.env.ANTHROPIC_API_KEY;
  const { key, args } = JSON.parse(readFileSync(join(dir, "seen"), "utf8"));
  expect(key).toBeUndefined();
  expect(args[args.indexOf("--model") + 1]).toBe("claude-haiku-5-5");
  expect(JSON.parse(args[args.indexOf("--json-schema") + 1]).required).toEqual(["problems"]);
  expect(args[args.indexOf("--system-prompt") + 1]).toEndWith("An empty list is a good answer.");
  expect(args).toContain("--no-session-persistence");
});

test("a review that did not happen is an error, not a clean page", async () => {
  fakeClaude(`console.log(${JSON.stringify(JSON.stringify({ type: "result", is_error: true, result: "Not logged in" }))})`);
  await expect(ask([], "x")).rejects.toThrow("Not logged in");
  fakeClaude("console.error('broken'); process.exit(1);");
  await expect(ask([], "x")).rejects.toThrow("broken");
});

const shapes = (name: string, bug?: string) => look(join(import.meta.dir, "shapes.poke.tsx"), { states: 1, ai: false, model: "", out: join(dir, name), bug });

test("cards with a link on top, lists that scroll and closed details are not hidden text", async () => {
  expect((await shapes("fine")).measured).toEqual([]);
}, 60_000);

test("hidden text is found below the first screen", async () => {
  expect((await shapes("low", "low")).measured.map(({ problem }) => problem)).toEqual(['"Too low to see" is hidden behind "Save"']);
}, 60_000);

test("an error inside the browser is in the report", async () => {
  expect((await shapes("crash", "crash")).errors.map(({ problem }) => problem)).toEqual(["Error: only in a browser"]);
}, 60_000);

test("a failed review keeps the pictures and is not a clean page", async () => {
  fakeClaude("console.error('overloaded'); process.exit(1);");
  const report = await look(signup, { states: 1, ai: true, model: "x", out: join(dir, "failed") });
  expect(report.pictures.length).toBe(2);
  expect(report.failed.length).toBe(2);
  expect(showLook(report)).toContain("overloaded");
  expect(showLook(report)).not.toContain("nothing broken");
}, 60_000);

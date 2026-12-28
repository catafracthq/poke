import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ask } from "../src/ask.ts";
import { look, pickStates } from "../src/look.ts";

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
  const file = join(dir, "claude");
  writeFileSync(file, `#!/bin/sh\n${script}\n`);
  chmodSync(file, 0o755);
  process.env.PATH = `${dir}:${path}`;
}

test("the review runs on the login, never on an API key", async () => {
  process.env.ANTHROPIC_API_KEY = "not-a-key";
  const answer = JSON.stringify({ type: "result", structured_output: { problems: [] } });
  fakeClaude(`cat > /dev/null; echo "key=$ANTHROPIC_API_KEY args=$*" > ${dir}/seen; echo '${answer}'`);
  expect(await ask([], "claude-haiku-5-5")).toEqual([]);
  delete process.env.ANTHROPIC_API_KEY;
  const seen = readFileSync(join(dir, "seen"), "utf8");
  expect(seen).toStartWith("key= args=");
  expect(seen).toContain("--model claude-haiku-5-5");
});

test("a review that did not happen is an error, not a clean page", async () => {
  fakeClaude(`cat > /dev/null; echo '${JSON.stringify({ type: "result", is_error: true, result: "Not logged in" })}'`);
  await expect(ask([], "x")).rejects.toThrow("Not logged in");
  fakeClaude("cat > /dev/null; echo broken >&2; exit 1");
  await expect(ask([], "x")).rejects.toThrow("broken");
});

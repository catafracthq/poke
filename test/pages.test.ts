import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { runTest } from "../src/run.ts";

const pages = (kind: string) => readdirSync(join(import.meta.dir, "pages", kind)).filter((name) => name.endsWith(".poke.tsx"));
const run = (kind: string, name: string) => runTest(join(import.meta.dir, "pages", kind, name), { runs: 100 });

const expected: Record<string, string[]> = {
  "filter.poke.tsx": ["late-answer-is-ignored"],
  "graphql.poke.tsx": ["double-click-sends-once", "failed-request-says-so"],
  "wizard-first.poke.tsx": ["required-field-is-marked"],
};

test.concurrent.each(pages("healthy"))("%s is healthy", async (name) => {
  const report = await run("healthy", name);
  expect(report.error).toBeUndefined();
  expect(report.findings.map(({ rule, message, steps }) => ({ rule, message, steps }))).toEqual([]);
  expect(report.status).toBe("pass");
}, 180_000);

test.concurrent.each(pages("broken"))("%s is caught", async (name) => {
  const report = await run("broken", name);
  expect(report.error).toBeUndefined();
  expect(report.findings.map(({ rule }) => rule).sort()).toEqual(expected[name] ?? ["failed-request-says-so"]);
}, 180_000);

import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { runTest } from "../src/run.ts";

const dir = join(import.meta.dir, "rules");
const files = readdirSync(dir).filter((name) => name.endsWith(".poke.tsx"));
const renamed: Record<string, string> = { "required-field-is-sent": "required-field-is-marked" };

describe.concurrent.each(files)("%s", (name) => {
  const file = join(dir, name);
  const rule = name.split(".")[0]!;

  test("passes when the page is healthy", async () => {
    const report = await runTest(file, { runs: 60 });
    expect(report.error).toBeUndefined();
    expect(report.findings).toEqual([]);
    expect(report.status).toBe("pass");
  }, 150_000);

  test("fails when the bug is planted, and the replay fails the same way", async () => {
    const report = await runTest(file, { runs: 60, plantBug: true });
    expect(report.error).toBeUndefined();
    const expected = renamed[rule] ?? rule;
    const found = report.findings.find((finding) => finding.rule === expected);
    expect(report.findings.map((finding) => finding.rule)).toContain(expected);
    const again = await runTest(file, { runs: 1, plantBug: true, replay: found!.replay, rules: [expected] });
    expect(again.findings.map((finding) => [finding.rule, finding.where])).toEqual([[found!.rule, found!.where]]);
  }, 150_000);
});

import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const poke = (...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, join(root, "src/cli.ts"), ...args], { cwd: root });
  return { exitCode, out: stdout.toString(), err: stderr.toString() };
};
const signup = "examples/signup/signup.poke.tsx";

test("exit 0 when nothing breaks", () => {
  const { exitCode, out } = poke("test", signup, "--runs", "20");
  expect(out).toStartWith("PASS");
  expect(exitCode).toBe(0);
}, 60_000);

test("exit 1 with steps, and the printed command repeats the failure", () => {
  const { exitCode, out } = poke("test", signup, "--runs", "20", "--bug", "silent-failure");
  expect(exitCode).toBe(1);
  expect(out).toContain("failed-request-says-so");
  const again = /again: +poke (.+)/.exec(out)![1]!;
  const { stdout, exitCode: code } = Bun.spawnSync(["sh", "-c", `${process.execPath} src/cli.ts ${again}`], { cwd: root });
  expect(code).toBe(1);
  expect(stdout.toString()).toContain("failed and the page shows no message");
}, 60_000);

test("exit 3 when Poke cannot run", () => {
  const dir = mkdtempSync(join(tmpdir(), "poke-test-"));
  const file = join(dir, "bad.poke.ts");
  writeFileSync(file, "export default { id: 'x', mount() { throw new Error('no mount for you') } }");
  const thrown = poke("test", file, "--runs", "4");
  expect(thrown.exitCode).toBe(3);
  expect(thrown.out).toContain("no mount for you");
  expect(poke("test", "nowhere.poke.ts").exitCode).toBe(3);
  expect(poke("test", signup, "--runs", "zero").exitCode).toBe(3);
  expect(poke("dance").exitCode).toBe(3);
  expect(poke("test", "--nope").exitCode).toBe(3);
}, 60_000);

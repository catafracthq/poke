import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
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
  const again = /again: +bunx poke (.+)/.exec(out)![1]!;
  const { stdout, exitCode: code } = Bun.spawnSync(["sh", "-c", `"${process.execPath.replaceAll("\\", "/")}" src/cli.ts ${again}`], { cwd: root });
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

const page = (name: string, html: string, more = "") => {
  const dir = join(mkdtempSync(join(tmpdir(), "poke-test-")), "my pages");
  const file = join(dir, name);
  const write = (inner: string) => writeFileSync(file, `export default { id: "x", bug: "it's bad", mount(root) { root.innerHTML = ${JSON.stringify(inner)} }, ${more} }`);
  mkdirSync(dir);
  write(html);
  return { file, write };
};
const again = (out: string) => /again: +bunx poke (.+)/.exec(out)![1]!;
const shell = (line: string) => {
  const { exitCode, stdout } = Bun.spawnSync(["sh", "-c", `"${process.execPath.replaceAll("\\", "/")}" src/cli.ts ${line}`], { cwd: root });
  return { exitCode, out: stdout.toString() };
};

test("the printed command survives spaces and quotes, and says when the page changed", () => {
  const { file, write } = page("dead.poke.ts", "<p>Hi</p><button>Dead</button>", `rules: { "isn't fine": ({ text }) => (text.includes("Bad") ? "bad" : null) }`);
  const dead = poke("test", file, "--runs", "8", "--bug", "it's bad");
  expect(shell(again(dead.out)).exitCode).toBe(1);
  write("<p>Hi</p>");
  const changed = shell(again(dead.out));
  expect(changed.exitCode).toBe(3);
  expect(changed.out).toContain("the page changed");
  write("<p>Bad</p>");
  const own = poke("test", file, "--runs", "8");
  expect(own.out).toContain("isn't fine");
  expect(shell(again(own.out)).exitCode).toBe(1);
}, 60_000);

test("many problems on the first page do not hide the others", () => {
  const { file } = page("many.poke.ts", `<p>Hi</p>${'<input type="text">'.repeat(14)}<button>Dead</button>`);
  const [report] = JSON.parse(poke("test", file, "--runs", "20", "--json").out);
  expect(report.findings.filter(({ rule }: any) => rule === "control-has-name").length).toBe(14);
  expect(report.findings.map(({ where }: any) => where)).toContain('button "Dead"');
}, 60_000);

test("a wrong rule name or seed is not a pass", () => {
  const typo = poke("test", signup, "--runs", "4", "--rule", "typo-rule");
  expect(typo.exitCode).toBe(3);
  expect(typo.out).toContain("unknown rule typo-rule");
  expect(poke("test", signup, "--seed", "abc").exitCode).toBe(3);
}, 60_000);

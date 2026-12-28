import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Action, Problem } from "./types.ts";
import { words } from "./words.ts";

export interface Options {
  runs: number;
  maxSteps?: string;
  seed?: string;
  replay?: string;
  bug?: string;
  plantBug?: boolean;
  rules?: string[];
}

export interface Finding {
  rule: string;
  where: string;
  message: string;
  steps: string[];
  replay: string;
}

export interface Trace {
  alive: string[];
  steps: { action: Action; clicks: string[]; text: string }[];
}

export interface Report {
  file: string;
  id: string;
  status: "pass" | "fail" | "error";
  runs: number;
  steps: number;
  ms: number;
  findings: Finding[];
  more?: true;
  error?: string;
}

const tearBin = join(dirname(fileURLToPath(import.meta.resolve("@anomaly/tear"))), "bin/tear.mjs");
const model = join(import.meta.dir, "poke.tear.ts");

async function tear(file: string, args: string[], env: Record<string, string>) {
  const child = Bun.spawn([process.execPath, tearBin, "test", model, "--json", ...args], {
    env: { ...process.env, NODE_ENV: "test", ...env, POKE_FILE: file },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  try {
    return { code, err, report: JSON.parse(out) };
  } catch {
    return { code, err: err.trim() || out.trim(), report: null };
  }
}

const bugArgs = ({ bug, plantBug }: Pick<Options, "bug" | "plantBug">) => (bug ? ["--bug-name", bug] : plantBug ? ["--plant-bug"] : []);

async function withTraces<T>(use: (path: (index: number) => string, read: () => Trace[]) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "poke-"));
  const read = () =>
    readdirSync(dir).flatMap((name) =>
      readFileSync(join(dir, name), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Trace),
    );
  try {
    return await use((index) => join(dir, `${index}.jsonl`), read);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function survey(file: string, options: Pick<Options, "bug" | "plantBug">): Promise<Trace[]> {
  return withTraces(async (path, read) => {
    const { error } = await batch(file, ["--runs", "20", "--no-shrink", ...bugArgs(options)], { POKE_TRACE: path(0), POKE_RULES: "[]" });
    if (error) throw new Error(error);
    return read();
  });
}

function finding(failure: any): Finding[] {
  const problems = JSON.parse(failure.kind.message) as Problem[];
  let waiting: string[] | undefined;
  const steps = (failure.steps as any[]).map(({ step, snapshot }) => {
    const text = words(step, waiting);
    waiting = snapshot?.waiting;
    return text;
  });
  return (steps.length ? problems.slice(0, 1) : problems).map((problem) => ({ ...problem, steps, replay: failure.replayToken }));
}

const idOf = ({ rule, where }: Finding) => `${rule}: ${where}`;
const ROUNDS = 6;
const SEEDS = 2;

interface Batch {
  runs: number;
  steps: number;
  id: string;
  findings: Finding[];
  error?: string;
}

async function batch(file: string, args: string[], env: Record<string, string>): Promise<Batch> {
  const { report, err, code } = await tear(file, args, env);
  const failures: any[] = report?.failures ?? (report?.failure ? [report.failure] : []);
  const broken = failures.find(({ kind }) => kind.kind !== "assert");
  const base = { runs: report?.runs ?? 0, steps: report?.totalSteps ?? 0, id: report?.testId ?? "" };
  if (!report || code > 1 || broken) {
    const error = broken ? `${broken.kind.kind}: ${broken.kind.message ?? JSON.stringify(broken.kind)}` : err || JSON.stringify(report).slice(0, 2000);
    return { ...base, findings: [], error };
  }
  return { ...base, findings: failures.flatMap(finding) };
}

export async function runTest(file: string, options: Options): Promise<Report> {
  const start = performance.now();
  const env: Record<string, string> = {};
  if (options.rules?.length) env.POKE_RULES = JSON.stringify(options.rules);
  const args = [...bugArgs(options)];
  if (options.maxSteps) args.push("--max-steps", options.maxSteps);
  const best = new Map<string, Finding>();
  const total = { runs: 0, steps: 0, id: "" };
  let error: string | undefined;
  let more = false;
  const keep = (batches: Batch[]) => {
    for (const { runs, steps, id, findings, error: wrong } of batches) {
      total.runs += runs;
      total.steps += steps;
      total.id ||= id;
      error ??= wrong;
      for (const item of findings) {
        const old = best.get(idOf(item));
        if (!old || item.steps.length < old.steps.length) best.set(idOf(item), item);
      }
    }
  };
  if (options.replay) keep([await batch(file, [...args, "--replay", options.replay], env)]);
  else {
    await withTraces(async (path, read) => {
      const first = BigInt(options.seed ?? 1);
      const runs = String(Math.ceil(options.runs / SEEDS / 2));
      for (let round = 0, before = -1; round < ROUNDS && (round < 2 || best.size > before) && !error; round++) {
        before = best.size;
        const alive = round === 0 ? ["*"] : [...new Set(read().flatMap((trace) => trace.alive))].sort();
        const known = [...best.keys()].sort();
        const run = (index: number) => {
          const seed = String(first + BigInt(round * SEEDS + index));
          const extra = { POKE_ALIVE: JSON.stringify(alive), POKE_KNOWN: JSON.stringify(known), POKE_TRACE: path(round * SEEDS + index) };
          return batch(file, [...args, "--runs", runs, "--seed", seed, "--keep-going", "--max-trials", "60"], { ...env, ...extra });
        };
        keep(await Promise.all(Array.from({ length: SEEDS }, (_, index) => run(index))));
        more = round === ROUNDS - 1 && best.size > before;
      }
    });
  }
  if (options.replay && error?.includes("changed since")) error = "the page changed, so these steps no longer exist: run poke test on the whole file again";
  const findings = [...best.values()];
  const status = error ? "error" : findings.length ? "fail" : "pass";
  return { file, id: total.id, status, runs: total.runs, steps: total.steps, ms: Math.round(performance.now() - start), findings, ...(more ? { more } : {}), ...(error ? { error } : {}) };
}

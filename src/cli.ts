#!/usr/bin/env bun
import { relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { runTest, type Options, type Report } from "./run.ts";

const HELP = `poke: pokes your UI like an impatient person and tells you what broke

  poke test [files]     poke the page without a browser (default: every *.poke.ts, *.poke.tsx)
  poke look <file|url>  take pictures in Chromium and let Claude Haiku look at them

poke test
  --runs <n>            at least how many times to start over and attack again (default 100)
  --max-steps <n>       how many pokes in one run (default: the file's maxSteps, or 16, and more for a long form)
  --seed <n>            start from another seed
  --rule <name>         check only this rule, or 'rule: place' (repeat for more)
  --replay <token>      repeat one failure exactly
  --plant-bug           turn on the file's planted bug: this run must fail
  --bug <name>          turn on the planted bug with this name
  --json                print the report as JSON

poke look
  --states <n>          how many different states to photograph, files only (default 4)
  --no-ai               only save the pictures
  --model <id>          default claude-haiku-5-5, through your Claude Code login
  --out <dir>           default .poke/look
  --plant-bug, --bug, --json as above

Exit codes: 0 nothing broke, 1 something broke, 3 Poke could not run`;

const print = (text: string) => void process.stdout.write(`${text}\n`);
const quit = (text: string): never => {
  process.stderr.write(`${text}\n`);
  process.exit(3);
};

function parse() {
  try {
    return parseArgs({
      allowPositionals: true,
      allowNegative: true,
      options: {
        runs: { type: "string", default: "100" },
        "max-steps": { type: "string" },
        seed: { type: "string" },
        rule: { type: "string", multiple: true },
        replay: { type: "string" },
        "plant-bug": { type: "boolean" },
        bug: { type: "string" },
        json: { type: "boolean" },
        states: { type: "string", default: "4" },
        ai: { type: "boolean", default: true },
        model: { type: "string", default: "claude-haiku-5-5" },
        out: { type: "string", default: ".poke/look" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    return quit(`${(error as Error).message}\n\n${HELP}`);
  }
}

const count = (text: string, name: string) => {
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : quit(`--${name} needs a whole number above 0, not ${text}`);
};

const quote = (text: string) => (/^[\w./:@-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

function show(report: Report, options: Options) {
  const name = relative(process.cwd(), report.file).replaceAll("\\", "/");
  const time = `${(report.ms / 1000).toFixed(1)} s`;
  if (report.status === "error") return print(`ERROR ${name}\n${report.error}\n`);
  const attacks = () => {
    for (const { request, ways, of } of report.attacked) print(`   attacked ${request} in ${ways} of ${of} ways`);
    for (const button of report.unsent) print(`   never sent a request with ${button}`);
    for (const button of report.off) print(`   never pressed ${button}: it was always off`);
    for (const field of report.unused) print(`   never saw a field named ${JSON.stringify(field)}, so its values were not used`);
    for (const { rule, where } of report.unsure) print(`   not counted: ${rule}: ${where}. It failed after other runs but not on a clean start, so something outlives the page, such as a global store or toasts. Reset it in mount`);
    if (!report.attacked.length) print("   found no request to attack: Poke checked only what it could click and type");
    print("");
  };
  if (report.status === "pass" || report.status === "unsure") {
    print(`${report.status.toUpperCase()} ${name}: ${report.runs} runs, ${report.steps} pokes, ${time}`);
    return attacks();
  }
  print(`FAIL ${name}: ${report.findings.length} ${report.findings.length === 1 ? "problem" : "problems"} in ${time}\n`);
  report.findings.forEach((item, index) => {
    print(`${index + 1}. ${item.rule}`);
    print(`   ${item.where}: ${item.message}`);
    if (!item.steps.length) print("   steps: just open the page");
    item.steps.forEach((step, at) => print(`   ${at === 0 ? "steps:" : "      "} ${at + 1}. ${step}`));
    const bug = options.bug ? ` --bug ${quote(options.bug)}` : options.plantBug ? " --plant-bug" : "";
    print(`   again:  bunx poke test ${quote(name)}${bug} --rule ${quote(`${item.rule}: ${item.where}`)} --replay ${item.replay}\n`);
  });
  if (!options.replay) attacks();
  if (report.more) print("There may be more problems: fix these and run it again.\n");
}

const { values, positionals } = parse();
const [command, ...targets] = positionals;
if (values.help || !command) {
  print(HELP);
  process.exit(command || values.help ? 0 : 3);
}

if (command === "test") {
  if (values.seed !== undefined && !/^\d+$/.test(values.seed)) quit(`--seed needs a whole number, not ${values.seed}`);
  const options: Options = {
    runs: count(values.runs, "runs"),
    maxSteps: values["max-steps"],
    seed: values.seed,
    replay: values.replay,
    bug: values.bug,
    plantBug: values["plant-bug"],
    rules: values.rule,
  };
  const found = targets.length ? targets : [...new Bun.Glob("**/*.poke.{ts,tsx,js,jsx}").scanSync(".")].filter((path) => !path.includes("node_modules")).sort();
  if (!found.length) quit("no *.poke.tsx file here");
  if (options.replay && found.length > 1) quit("--replay needs exactly one file");
  const reports: Report[] = [];
  for (const target of found) {
    const file = resolve(target);
    if (!(await Bun.file(file).exists())) quit(`${target} does not exist`);
    const report = await runTest(file, options);
    reports.push(report);
    if (!values.json) show(report, options);
  }
  if (values.json) print(JSON.stringify(reports, null, 2));
  process.exit(reports.some(({ status }) => status === "error" || status === "unsure") ? 3 : reports.some(({ status }) => status === "fail") ? 1 : 0);
} else if (command === "look") {
  if (targets.length !== 1) quit("poke look needs one file or one address");
  if (/^https?:/.test(targets[0]!) && (values.bug || values["plant-bug"])) quit("--bug and --plant-bug need a poke file, not an address");
  const { look, showLook } = await import("./look.ts");
  const report = await look(targets[0]!, {
    states: count(values.states, "states"),
    ai: values.ai,
    model: values.model,
    out: resolve(values.out),
    bug: values.bug,
    plantBug: values["plant-bug"],
  }).catch((error: Error) => quit(error.message));
  print(values.json ? JSON.stringify(report, null, 2) : showLook(report));
} else quit(`unknown command ${command}\n\n${HELP}`);

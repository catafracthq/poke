import { expect, test } from "bun:test";
import { join } from "node:path";
import { emptyMemory, merge, plansFor, targetOf, type Route } from "../src/attack.ts";
import { runTest } from "../src/run.ts";

const save: Route = {
  steps: [{ do: "click", on: 'button "New"' }, { do: "fill", except: null }, { do: "click", on: 'button "Save"' }],
  fields: [{ key: 'field "Name"', bad: ["", " "] }],
  changes: true,
  dialog: true,
};

test("a save is attacked on purpose, always after the steps that reach it", () => {
  const plans = plansFor("POST /api/people", save);
  const moves = (name: string) => plans.find(({ id }) => id.endsWith(`| ${name}`))!.moves;
  expect(moves("the server fails").slice(0, 5)).toEqual([...save.steps, "fail it", "press again"]);
  expect(moves("double click").slice(0, 3)).toEqual([...save.steps.slice(0, 2), { do: "double click", on: 'button "Save"' }]);
  expect(moves("nothing filled in").slice(0, 2)).toEqual([save.steps[0]!, save.steps[2]!]);
  expect(moves('value 2 in field "Name"').slice(2, 4)).toEqual([{ do: "type", on: 'field "Name"', value: " " }, save.steps[2]!]);
  expect(new Set(plans.map(({ id }) => id)).size).toBe(plans.length);
});

test("rounds share the shortest way to each request", () => {
  const long: Route = { ...save, steps: [{ do: "escape" }, ...save.steps] };
  const target = targetOf({ method: "PUT", path: "/api/people/42" });
  expect(target).toBe("PUT /api/people/:id");
  const both = merge([{ ...emptyMemory(), routes: { [target]: long }, done: { a: 1 } }, { ...emptyMemory(), routes: { [target]: save }, done: { a: 3 } }]);
  expect(both.routes[target]).toEqual(save);
  expect(both.done).toEqual({ a: 3 });
});

test("a form hidden in a crowded page is attacked in every way", async () => {
  const report = await runTest(join(import.meta.dir, "rules/failed-request-says-so.crowded.poke.tsx"), { runs: 100 });
  const post = report.attacked.find(({ request }) => request === "POST /api/suppliers")!;
  expect(post.of).toBeGreaterThan(10);
  expect(post.ways).toBe(post.of);
  expect(report.unsent).toEqual([]);
}, 150_000);

test("a step limit does not hide a bug", async () => {
  const report = await runTest(join(import.meta.dir, "rules/failed-request-says-so.poke.tsx"), { runs: 20, plantBug: true, maxSteps: "10" });
  expect(report.status).toBe("fail");
  expect(report.unsure).toEqual([]);
}, 150_000);

test("a form with many steps is finished and attacked", async () => {
  const report = await runTest(join(import.meta.dir, "steps.poke.tsx"), { runs: 100, plantBug: true });
  expect(report.findings.map(({ rule, where }) => `${rule}: ${where}`)).toEqual(["failed-request-says-so: POST /api/orders"]);
  expect(report.off).toEqual([]);
}, 150_000);

test("a problem that only happens after another run is not counted, and says so", async () => {
  const report = await runTest(join(import.meta.dir, "leak.poke.tsx"), { runs: 40 });
  expect(report.error).toBeUndefined();
  expect(report.findings).toEqual([]);
  expect(report.status).toBe("unsure");
  expect(report.unsure.map(({ rule }) => rule)).toEqual(["failed-request-says-so"]);
  expect(report.unused).toEqual(["Nmae"]);
}, 150_000);

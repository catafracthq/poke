import type { Action, FieldInfo, Snapshot } from "./types.ts";

export type Offer = [action: Action, weight: number];

const some = (group: string[]) => (group.length > 14 ? [...group.slice(0, 12), ...group.slice(-2)] : group);

export function offers(page: Snapshot): Offer[] {
  const out: Offer[] = [];
  const spread = (actions: Action[], weight: number) => weight && actions.forEach((action) => out.push([action, Math.ceil((weight * 1000) / actions.length)]));
  const input = (how: "type" | "pick", items: FieldInfo[]) => items.flatMap(({ key, values }) => values.map((value): Action => ({ do: how, on: key, value })));
  const groups = page.clicks.map(some);
  const waits = page.timers ? 8 : 1;
  spread([300, 1000, 5000].map((ms) => ({ do: "wait", ms })), waits);
  for (const group of groups) spread(group.map((on) => ({ do: "click", on })), 7 / groups.length);
  spread(input("type", page.fields), 6);
  spread([null, ...page.fields.map(({ key }) => key)].map((except) => ({ do: "fill", except })), page.fields.length + page.picks.length ? 3 : 0);
  spread(page.fields.map(({ key }) => ({ do: "enter", on: key })), 1);
  spread(input("pick", page.picks), 3);
  for (const group of groups) spread(group.map((on) => ({ do: "double click", on })), 2 / groups.length);
  if (page.waiting.length) {
    const calls = page.waiting.map((_, call) => call);
    out.push([{ do: "answer all" }, 6000]);
    spread(calls.map((call) => ({ do: "answer", call })), 5);
    spread(calls.map((call) => ({ do: "fail", call })), 2);
    spread(calls.map((call) => ({ do: "cut", call })), 1);
  }
  if (page.dialog) out.push([{ do: "escape" }, 1000]);
  return out;
}

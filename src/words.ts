import type { Action } from "./types.ts";

const nth = (call: number, waiting?: string[]) => waiting?.[call] ?? `waiting request ${call + 1}`;
const quote = (value: string) => JSON.stringify(value.length > 40 ? `${value.slice(0, 37)}...` : value);

export function words(action: Action, waiting?: string[]): string {
  switch (action.do) {
    case "wait":
      return `wait ${action.ms} ms`;
    case "click":
    case "double click":
      return `${action.do} ${action.on}`;
    case "enter":
      return `press Enter in ${action.on}`;
    case "answer all":
      return "the server answers everything";
    case "escape":
      return "press Escape";
    case "type":
      return action.value ? `type ${quote(action.value)} in ${action.on}` : `empty ${action.on}`;
    case "pick":
      return `pick ${quote(action.value)} in ${action.on}`;
    case "fill":
      return action.except ? `fill every empty field except ${action.except}` : "fill every empty field";
    case "answer":
      return `the server answers ${nth(action.call, waiting)}`;
    case "fail":
      return `the server fails ${nth(action.call, waiting)} with a 500`;
    case "cut":
      return `the connection drops during ${nth(action.call, waiting)}`;
  }
}

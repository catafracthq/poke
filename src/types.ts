export interface ApiRequest {
  method: string;
  url: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: any;
}

export interface PageView {
  document: Document;
  root: HTMLElement;
  text: string[];
  waiting: ApiRequest[];
}

export type Rule = (page: PageView) => string | null | undefined | void;

export type Ignore = string | { rule: string; where: string | RegExp };

export interface Poke<S = any> {
  id: string;
  mount(root: HTMLElement, ctx: { bug?: string }): void | (() => void) | Promise<void | (() => void)>;
  state?: () => S;
  api?(request: ApiRequest, state: S): unknown;
  url?: string;
  values?: Record<string, string[]>;
  main?: string[];
  rules?: Record<string, Rule>;
  ignore?: Ignore[];
  maxSteps?: number;
  bug?: string;
}

export interface PokeConfig {
  modules?: Record<string, string>;
  setup?: string;
  env?: Record<string, string>;
  look?: {
    css?: string[];
    plugins?: unknown[];
    chrome?: string;
  };
}

export type Action =
  | { do: "wait"; ms: number }
  | { do: "click" | "double click" | "enter"; on: string }
  | { do: "type" | "pick"; on: string; value: string }
  | { do: "fill"; except: string | null }
  | { do: "escape" | "answer all" }
  | { do: "answer" | "fail" | "cut"; call: number };

export interface Problem {
  rule: string;
  where: string;
  message: string;
}

export interface FieldInfo {
  key: string;
  values: string[];
}

export interface Snapshot {
  clicks: string[][];
  fresh: string[];
  fields: FieldInfo[];
  picks: FieldInfo[];
  timers: number;
  dialog: boolean;
  waiting: string[];
  targets: string[];
  mains: string[];
  submits: string[];
  off: string[];
  empty: boolean;
  aim: { action: Action; sure: boolean } | null;
  race: { again: string | null; call: number | null };
  problems: Problem[];
  text: string;
}

import type { Poke, PokeConfig } from "./types.ts";

export type { ApiRequest, Ignore, PageView, Poke, PokeConfig, Rule } from "./types.ts";

export function poke<S>(spec: Poke<S>): Poke<S> {
  return spec;
}

export function config(value: PokeConfig): PokeConfig {
  return value;
}

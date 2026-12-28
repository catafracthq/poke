import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Poke, PokeConfig } from "./types.ts";

export async function findConfig(file: string): Promise<{ dir: string; config: PokeConfig }> {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    for (const name of ["poke.config.ts", "poke.config.js"]) {
      const path = join(dir, name);
      if (existsSync(path)) return { dir, config: (await import(path)).default };
    }
    if (dir === dirname(dir) || existsSync(join(dir, ".git"))) return { dir: dirname(file), config: {} };
  }
}

export function fileAt(dir: string, target: string): string {
  try {
    return Bun.resolveSync(target, dir);
  } catch {
    return Bun.resolveSync(`./${target}`, dir);
  }
}

export function moduleFiles(dir: string, config: PokeConfig): Record<string, string> {
  return Object.fromEntries(
    Object.entries(config.modules ?? {}).map(([name, target]) => {
      if (target.startsWith("@catafracthq/poke/")) return [name, resolve(import.meta.dir, `${target.slice("@catafracthq/poke/".length)}.ts`)];
      return [name, target.startsWith(".") ? resolve(dir, target) : fileAt(dir, target)];
    }),
  );
}

export async function loadPoke(file: string): Promise<Poke> {
  const spec = (await import(file)).default as Poke;
  if (!spec || typeof spec.id !== "string" || typeof spec.mount !== "function") {
    throw new Error(`${file} must export default poke({ id, mount })`);
  }
  return spec;
}

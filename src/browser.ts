import { measure } from "./measure.ts";
import { Session } from "./session.ts";
import type { Action, Poke } from "./types.ts";

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function start(spec: Poke, bug: string | undefined) {
  const clock = {
    pause: () => sleep(30),
    advance: (ms: number) => sleep(Math.min(ms, 1000)),
    timers: () => 0,
  };
  const session = new Session(spec, clock, new Set(), []);
  Object.assign(window, {
    poke: {
      measure,
      errors: () => session.failures(),
      open: () => session.open(bug),
      act: (action: Action) => session.act(action),
    },
  });
}

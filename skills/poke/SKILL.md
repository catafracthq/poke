---
name: poke
description: Find UI and UX bugs by poking a component without a browser, then look at pictures of it. Use after you write or change a form, dialog, page or any interactive component, and when someone reports a button that does nothing, a missing error message, a double send or a stale search result.
---

# Poke

Run it as `bunx poke`.

Poke finds the way to every request a real component can send, attacks each one on purpose, in memory, and reports what a person would complain about.

## Steps

1. Write `<name>.poke.tsx` next to the component. Mount the real component with its real providers. Fake only the server, in `api`.
2. Run `poke test <file>`. If it reports `fake-api-knows-request`, add that answer to `api` first.
3. Read the `attacked` lines. Every save you care about must be there. If one is missing, or the report says `never sent a request with` its button, the pass says nothing about it: add `values` the form accepts, or mount the form by itself.
4. Read each problem's steps. Decide if a person would call it a bug. If yes, fix the component. If no, add the narrowest `ignore` and tell the user which one and why.
5. Run the `again:` command from the report. After the fix it must pass, or say that the page changed and these steps no longer exist. Either way, run `poke test <file>` again: that full run is the proof.
6. Plant the bug you fixed behind `bug`, and check that `poke test <file> --plant-bug` exits 1.
7. For anything visual, run `poke look <file>`. Open the pictures it names and check each claim yourself before you change code. `Error in the page:` and `Measured:` lines come from the browser, the numbered lines are Claude Haiku's opinion. `Skipped` means the browser could not repeat those steps, often because a button is hidden at that size.

## Rules for you

- Do not weaken a rule, raise `ignore` or lower `--runs` to get a pass.
- Do not mock the component's own hooks or client. If something must be replaced, use `modules` in `poke.config.ts`.
- `poke look` sends pictures to Claude. Use fake data only.
- Exit codes: 0 nothing broke, 1 something broke, 3 Poke could not run or could not be sure. 3 is never a pass. If it says the page changed, do the full run.

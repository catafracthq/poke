# Poke

Poke pokes your UI like an impatient person and tells you what broke. It is [Tear](https://github.com/anomalyco/tear), but for UI and UX.

You do not write test steps. You give Poke a component and a fake server. Poke clicks, types, double clicks, answers requests late or not at all, and checks what a person would complain about. When something breaks, Tear shrinks it to the fewest steps and gives you a token that repeats it exactly.

```text
FAIL examples/signup/signup.poke.tsx: 1 problem in 9.4 s

1. failed-request-says-so
   POST /api/people: POST /api/people failed and the page shows no message
   steps: 1. fill every empty field
          2. click button "Save"
          3. the server fails POST /api/people with a 500
   again:  poke test examples/signup/signup.poke.tsx --rule 'failed-request-says-so: POST /api/people' --replay tpbt1_...
```

## Try it

Poke needs [Bun](https://bun.sh). It is not on npm yet, so run it from a clone.

```sh
bun install
bun src/cli.ts test examples/signup/signup.poke.tsx
bun src/cli.ts test examples/signup/signup.poke.tsx --plant-bug
bun src/cli.ts look examples/signup/signup.poke.tsx
```

## Write a poke file

```tsx
import { createRoot } from "react-dom/client";
import { poke } from "@catafracthq/poke";
import { Signup } from "./signup.tsx";

export default poke({
  id: "signup",
  mount(root) {
    const app = createRoot(root);
    app.render(<Signup />);
    return () => app.unmount();
  },
  api(request) {
    if (request.method === "POST" && request.path === "/api/people") return { id: 1 };
  },
});
```

`mount` gets an empty element, so any framework works, or none. `api` is the server: return JSON or a `Response`. Everything else is your real code.

| Field | What it does |
|---|---|
| `id` | The name in reports |
| `mount(root, { bug })` | Puts the UI in `root`. May return a function that removes it |
| `api(request, state)` | Answers a `fetch`. `request` has `method`, `path`, `query`, `headers`, `body` |
| `state()` | Makes the fake server's data, fresh for each run |
| `url` | The page address at the start, such as `/orders?tab=open` |
| `values` | What to type in a field, by its name: `{ Code: ["A-1", ""] }` |
| `main` | Names of main buttons that Poke cannot recognise by itself |
| `rules` | Your own checks: `{ "total-adds-up": ({ root, text }) => problem or null }` |
| `ignore` | A list of what is fine: `["loading-ends", { rule: "click-does-something", where: /Help/ }]`. `where` is a string or a regular expression |
| `maxSteps` | How many pokes in one run. Default 16 |
| `bug` | The name of a bug you plant on purpose. See below |

## The three parts

**1. No browser: `poke test`.** The component runs in Bun on [happy-dom](https://github.com/capricorn86/happy-dom), a fake page in memory. Nothing to open, no waiting: time is virtual.

**2. Tear inside.** Poke is a Tear test under the hood. Tear picks the steps, owns the clock, shrinks failures and replays them. That is how Poke finds double clicks that send twice and old answers that replace new ones.

**3. Pictures: `poke look`.** Rules cannot see ugly. `poke look` takes the most different states that `poke test` can reach, photographs them in Chromium at desktop and phone size, and asks Claude Haiku what is visibly broken. It uses the Claude Code login on your machine, so there is no API key. It also measures two things without AI: text hidden behind something, and a wrong field that looks like any other field. Errors inside the browser are in the report too.

```sh
poke look form.poke.tsx               # needs Chromium: bunx playwright install chromium
poke look form.poke.tsx --no-ai       # only pictures and measurements
poke look http://localhost:3000/login # a page that is already running
```

The pictures are sent to Claude. Use fake data. Haiku can be wrong, so `poke look` reports and never fails a build: it exits 0, or 3 when it could not run or Claude did not answer.

## The rules

| Rule | What it catches |
|---|---|
| `blocked-button-says-why` | The main button is off and nothing near it says why |
| `required-field-is-marked` | A required field is empty after you try to send, and nothing marks it. Or the form was sent anyway |
| `failed-request-says-so` | A request fails and the page says nothing |
| `loading-ends` | Every request is finished and the page still looks busy |
| `double-click-sends-once` | A double click sends the same change twice |
| `late-answer-is-ignored` | An old, slow answer replaces the answer to what you typed last |
| `click-does-something` | A click that never changes anything |
| `control-has-name` | A button or field that a screen reader cannot name |
| `no-uncaught-error` | An error nobody catches |
| `fake-api-knows-request` | Your `api` has no answer for a request, so the test is not real yet |

## Prove it can fail

A test that never failed proves nothing. Plant a bug and watch Poke find it:

```tsx
export default poke({ id: "signup", bug: "silent", mount: (root, { bug }) => { /* render the broken version when bug is set */ } });
```

`poke test --plant-bug` must exit 1. Every rule in this repository has a healthy page and a broken page in [`test/rules`](test/rules), and the tests check both.

## Project settings

Put `poke.config.ts` next to your code or in a folder above it:

```ts
import tailwind from "bun-plugin-tailwind";
import { config } from "@catafracthq/poke";

export default config({
  modules: { "next/navigation": "@catafracthq/poke/next/navigation" },
  env: { NEXT_PUBLIC_API_URL: "http://api.test" },
  look: { css: ["src/app/globals.css"], plugins: [tailwind] },
});
```

`modules` replaces an import with a file of yours. `setup` is a file to run first. `look.css` and `look.plugins` are what the pictures need to look like your app.

## What it cannot do

- It pokes what you mount: a form, a dialog, a page component. Server components and real routes need a browser.
- It holds `fetch`. `XMLHttpRequest` throws, WebSockets stay silent.
- Your file is loaded once and mounted many times. If you keep data in a module, such as a global store, reset it in `mount`.
- Pictures show images you import. Files from a public folder, such as `/logo.png`, are missing.
- `poke test` has no layout: it cannot know that something is too small or off the screen. That is what `poke look` is for.
- Clickable `<div>`s without a role are not found. A keyboard cannot find them either.
- Poking is random. A pass means nothing broke in this many runs, not that nothing can break. Use `--runs` and `--seed` to look further.
- The rules read the page as a person would, so they can be wrong. Use `ignore` and say what is fine.

## Exit codes

0 nothing broke, 1 something broke, 3 Poke could not run.

## Work on Poke

```sh
bun run check
bun run test
```

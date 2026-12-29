# Poke

Poke pokes your UI like an impatient person and tells you what broke. It is [Tear](https://github.com/anomalyco/tear), but for UI and UX.

You do not write test steps. You give Poke a component and a fake server. Poke first finds the way to every request your page can send, such as saving a form. Then it attacks each one on purpose, and checks what a person would complain about. When something breaks, Tear shrinks it to the fewest steps and gives you a token that repeats it exactly.

```text
FAIL examples/signup/signup.poke.tsx: 1 problem in 9.4 s

1. failed-request-says-so
   POST /api/people: POST /api/people failed and the page shows no message
   steps: 1. fill every empty field
          2. click button "Save"
          3. the server fails POST /api/people with a 500
   again:  bunx poke test examples/signup/signup.poke.tsx --rule 'failed-request-says-so: POST /api/people' --replay tpbt1_...
```

## Try it

Poke needs [Bun](https://bun.sh).

```sh
bun add -d @catafract/poke
bunx poke test signup.poke.tsx
```

This repository has an example. Run it from a clone:

```sh
bun install
bun src/cli.ts test examples/signup/signup.poke.tsx
bun src/cli.ts test examples/signup/signup.poke.tsx --plant-bug
bun src/cli.ts look examples/signup/signup.poke.tsx
```

## Write a poke file

```tsx
import { createRoot } from "react-dom/client";
import { poke } from "@catafract/poke";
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
| `values` | What to type in a field, by its name: `{ Code: ["A-1", ""] }`. The first value must be a good one |
| `main` | Names of main buttons that Poke cannot recognise by itself |
| `rules` | Your own checks: `{ "total-adds-up": ({ root, text }) => problem or null }` |
| `ignore` | A list of what is fine: `["loading-ends", { rule: "click-does-something", where: /Help/ }]`. `where` is a string or a regular expression |
| `maxSteps` | How many pokes in one run. Default 16 |
| `bug` | The name of a bug you plant on purpose. See below |

## How it attacks

Poke does not press buttons and hope. It scouts the page, remembers the shortest way to each request, and then goes back to break it:

- the server fails, or the connection drops, and it presses again
- a double click, and a second press while the first one is still sending
- nothing filled in, and one wrong value at a time: empty, spaces, a negative number, HTML, a very long text
- Enter instead of the button
- leaving the dialog while it is sending
- the server fails twice in a row
- an old answer that arrives after the new one, for a search, a tab or a filter

The report says what was attacked, so you know what a pass is worth:

```text
PASS suppliers.poke.tsx: 100 runs, 1600 pokes, 23.8 s
   attacked GET /api/suppliers in 2 of 2 ways
   attacked POST /api/suppliers in 15 of 15 ways
```

`never sent a request with button "Save"` means Poke did not get through that button. `never pressed button "Send": it was always off` means the same for a button that never turned on. That pass says nothing about it: add `values` the form accepts, or mount the form by itself.

Every problem is repeated from a clean start before it is reported. If it does not repeat, something outlives the page, such as a global store or a toast library. Poke prints it as `not counted` and exits 3, because it cannot tell. Reset it in `mount`, for example with `toast.dismiss()`.

## The three parts

**1. No browser: `poke test`.** The component runs in Bun on [happy-dom](https://github.com/capricorn86/happy-dom), a fake page in memory. Nothing to open, no waiting: time is virtual.

**2. Tear inside.** Poke is a Tear test under the hood. Poke plans the attack and tells Tear which step matters most. Tear owns the clock, adds some chance between attacks, shrinks failures and replays them.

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
| `failed-request-says-so` | A request fails and the page says nothing, or says there is nothing to show |
| `loading-ends` | Every request is finished and the page still looks busy |
| `double-click-sends-once` | A double click, or a second press while it is still sending, sends the same change twice |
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
import { config } from "@catafract/poke";

export default config({
  modules: { "next/navigation": "@catafract/poke/next/navigation" },
  env: { NEXT_PUBLIC_API_URL: "http://api.test" },
  look: { css: ["src/app/globals.css"], plugins: [tailwind] },
});
```

This example uses Tailwind: `bun add -d tailwindcss bun-plugin-tailwind`. `modules` replaces an import with a file of yours. `setup` is a file to run first. `look.css` and `look.plugins` are what the pictures need to look like your app.

## What it cannot do

- It pokes what you mount: a form, a dialog, a page component. Server components and real routes need a browser.
- It holds `fetch`. `XMLHttpRequest` throws, WebSockets stay silent.
- Your file is loaded once and mounted many times. If you keep data in a module, such as a global store, reset it in `mount`.
- Pictures show images you import. Files from a public folder, such as `/logo.png`, are missing.
- It does not choose files to upload, and it cannot guess a `pattern` or a word you must type to confirm. Give those in `values`, or mount the part after it.
- Buttons that may be pressed twice on purpose, such as "+1", look like a double send. Use `ignore`.
- A page that loads data early, and shows the error only when you open a panel, is reported. Use `ignore` if that is fine.
- `poke test` has no layout: it cannot know that something is too small or off the screen. That is what `poke look` is for.
- Clickable `<div>`s without a role are not found. A keyboard cannot find them either.
- A pass means nothing broke in these attacks, not that nothing can break. Read which requests were attacked, and use `--runs` and `--seed` to look further.
- The rules read the page as a person would, so they can be wrong. Use `ignore` and say what is fine.

## For coding agents

The package has a skill at `node_modules/@catafract/poke/skills/poke/SKILL.md`. Copy that folder to `.claude/skills` or point your agent at it.

## Exit codes

0 nothing broke, 1 something broke, 3 Poke could not run or could not be sure.

## Work on Poke

```sh
bun run check
bun run test
```

## License

[MIT](LICENSE)

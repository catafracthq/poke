import { controls, visible } from "./page.ts";
import { Session } from "./session.ts";
import type { Action, Poke } from "./types.ts";

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function covered(): string[] {
  const out = new Set<string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue?.replace(/\s+/g, " ").trim();
    const owner = node.parentElement;
    if (!text || !owner || !visible(owner)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const boxes = [...range.getClientRects()].filter((box) => box.width > 1 && box.height > 1);
    const hits = boxes.map((box) => document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    const covers = hits.filter((hit) => hit && !owner.contains(hit) && !hit.contains(owner));
    const top = covers[0];
    if (!top || covers.length < boxes.length) continue;
    if (getComputedStyle(owner).pointerEvents === "none" || floats(top)) continue;
    out.add(`"${text.slice(0, 80)}" is hidden behind ${top.textContent?.trim() ? `"${top.textContent.trim().slice(0, 40)}"` : `a <${top.tagName.toLowerCase()}>`}`);
  }
  return [...out];
}

export function unmarked(): string[] {
  const out: string[] = [];
  const paint = (el: Element) => {
    const { borderColor, borderWidth, boxShadow, outline, backgroundColor, color } = getComputedStyle(el);
    return [borderColor, borderWidth, boxShadow, outline, backgroundColor, color].join("|");
  };
  for (const { el, name } of controls(document)) {
    if (!el.matches("[aria-invalid='true']")) continue;
    const old = el.style.transition;
    el.style.transition = "none";
    const wrong = paint(el);
    el.setAttribute("aria-invalid", "false");
    const fine = paint(el);
    el.setAttribute("aria-invalid", "true");
    el.style.transition = old;
    if (wrong !== fine) continue;
    const ids = `${el.getAttribute("aria-describedby") ?? ""} ${el.getAttribute("aria-errormessage") ?? ""}`.split(/\s+/).filter(Boolean);
    const messages = ids.flatMap((id) => document.getElementById(id) ?? []).filter((item) => visible(item));
    const normal = getComputedStyle(el.parentElement ?? document.body).color;
    if (messages.some((item) => getComputedStyle(item).color !== normal)) continue;
    const peers = [...document.querySelectorAll(el.tagName)].filter((item) => item !== el && !item.matches("[aria-invalid='true']") && visible(item));
    if (peers.some((item) => paint(item) !== wrong)) continue;
    out.push(`field "${name}" has a mistake but looks like any other field`);
  }
  return out;
}

function floats(el: Element): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (["fixed", "sticky"].includes(getComputedStyle(node).position) || node.matches("dialog,[role]:not([role='button'])")) return true;
  }
  return false;
}

export function start(spec: Poke, bug: string | undefined) {
  const clock = {
    pause: () => sleep(30),
    advance: (ms: number) => sleep(Math.min(ms, 400)),
    timers: () => 0,
  };
  const session = new Session(spec, clock, new Set(), []);
  Object.assign(window, {
    poke: {
      measure: () => [...covered(), ...unmarked()],
      open: () => session.open(bug),
      act: (action: Action) => session.act(action),
    },
  });
}

import { controls, visible } from "./page.ts";

const POPUP = "dialog,[popover],[role='dialog'],[role='alertdialog'],[role='menu'],[role='listbox'],[role='tooltip']";
const SHOWS = "img,canvas,video,iframe,input,select,textarea,svg,svg *";
const shown = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });

function lines(node: Node): DOMRect[] {
  const range = document.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()].filter((box) => box.width > 1 && box.height > 1);
}

function clipped(boxes: DOMRect[], owner: Element): DOMRect[] {
  let out = boxes;
  for (let el: Element | null = owner; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.overflow === "visible" && style.clip === "auto" && style.clipPath === "none") continue;
    const edge = el.getBoundingClientRect();
    out = out.flatMap((box) => {
      const [left, top] = [Math.max(box.left, edge.left), Math.max(box.top, edge.top)];
      const [width, height] = [Math.min(box.right, edge.right) - left, Math.min(box.bottom, edge.bottom) - top];
      return width > 1 && height > 1 ? [new DOMRect(left, top, width, height)] : [];
    });
  }
  return out;
}

function paints(el: Element, x: number, y: number): boolean {
  if (!shown(el)) return false;
  const { backgroundColor, backgroundImage } = getComputedStyle(el);
  if (el.matches(SHOWS) || backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(backgroundColor)) return true;
  return [...el.childNodes].some((node) => node.nodeType === 3 && node.nodeValue?.trim() && lines(node).some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom));
}

function coverAt(owner: Element, x: number, y: number): Element | undefined {
  for (const el of document.elementsFromPoint(x, y)) {
    if (owner.contains(el) || el.contains(owner)) return;
    if (paints(el, x, y)) return el;
  }
}

function floats(el: Element, owner: Element): boolean {
  for (let node: Element | null = el; node && !node.contains(owner); node = node.parentElement) {
    const { position } = getComputedStyle(node);
    if (["fixed", "sticky"].includes(position) || node.matches(POPUP) || (position === "absolute" && node.querySelector(POPUP))) return true;
  }
  return false;
}

export function covered(): string[] {
  const out = new Set<string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue?.replace(/\s+/g, " ").trim();
    const owner = node.parentElement;
    if (!text || !owner || !visible(owner) || !shown(owner) || getComputedStyle(owner).pointerEvents === "none") continue;
    const first = lines(node)[0];
    if (first && (first.top < 0 || first.bottom > innerHeight)) window.scrollTo({ top: first.top + scrollY - innerHeight / 2, behavior: "instant" });
    const boxes = clipped(lines(node), owner);
    const covers = boxes.flatMap((box) => coverAt(owner, box.x + box.width / 2, box.y + box.height / 2) ?? []);
    const top = covers[0];
    if (!top || covers.length < boxes.length || floats(top, owner)) continue;
    out.add(`"${text.slice(0, 80)}" is hidden behind ${top.textContent?.trim() ? `"${top.textContent.trim().slice(0, 40)}"` : `a <${top.tagName.toLowerCase()}>`}`);
  }
  window.scrollTo({ top: 0, behavior: "instant" });
  return [...out];
}

function paint(el: Element) {
  const { borderColor, borderWidth, boxShadow, outline, backgroundColor, color } = getComputedStyle(el);
  return [borderColor, borderWidth, boxShadow, el.matches(":focus") ? "" : outline, backgroundColor, color].join("|");
}

function bare(el: Element): string {
  const saved = [...el.attributes].filter(({ name }) => name === "class" || name === "style" || name.startsWith("data-")).map(({ name, value }) => [name, value] as const);
  for (const [name] of saved) el.removeAttribute(name);
  (el as HTMLElement).style.transition = "none";
  const out = paint(el);
  el.removeAttribute("style");
  for (const [name, value] of saved) el.setAttribute(name, value);
  return out;
}

export function unmarked(): string[] {
  const out: string[] = [];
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
    if (peers.length ? !peers.some((item) => paint(item) === wrong) : bare(el) !== wrong) continue;
    out.push(`field "${name}" has a mistake but looks like any other field`);
  }
  return out;
}

export const measure = () => [...covered(), ...unmarked()];

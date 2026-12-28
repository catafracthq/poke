import type { Action } from "./types.ts";

export type Kind = "button" | "link" | "field" | "list" | "box" | "tab" | "option" | "menu item";

export interface Control {
  key: string;
  kind: Kind;
  name: string;
  el: HTMLElement;
  off: boolean;
}

const HIDDEN = "[hidden],[inert],[aria-hidden='true'],template,noscript,script,style";
const DIALOG = "dialog[open],[role='dialog'],[role='alertdialog']";
const ROLES: Record<string, Kind> = {
  button: "button",
  link: "link",
  tab: "tab",
  option: "option",
  menuitem: "menu item",
  menuitemcheckbox: "menu item",
  menuitemradio: "menu item",
  checkbox: "box",
  radio: "box",
  switch: "box",
  combobox: "button",
};
const CONTROLS = ["button", "a[href]", "input", "select", "textarea", "summary", ...Object.keys(ROLES).map((role) => `[role='${role}']`)].join(",");

const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

type Seen = Map<Element, boolean>;

const fake = "happyDOM" in globalThis;
let sheetsKey = "";
let hiders: { display: string; visibility: string } = { display: "", visibility: "" };

function hidingRules(doc: Document) {
  const sheets = [...doc.styleSheets];
  const key = sheets.map((sheet) => sheet.cssRules.length).join();
  if (key === sheetsKey) return hiders;
  sheetsKey = key;
  const rules = sheets.flatMap((sheet) => [...sheet.cssRules]) as CSSStyleRule[];
  const pick = (property: "display" | "visibility", value: string) =>
    rules
      .filter((rule) => rule.style?.[property] === value)
      .map((rule) => rule.selectorText)
      .join(",");
  hiders = { display: pick("display", "none"), visibility: pick("visibility", "hidden") };
  return hiders;
}

function styledAs(el: Element, property: "display" | "visibility", value: string): boolean {
  if (!fake) return getComputedStyle(el)[property] === value;
  if ((el as HTMLElement).style?.[property] === value) return true;
  const selector = hidingRules(el.ownerDocument)[property];
  return selector !== "" && el.matches(selector);
}

function displayed(el: Element, seen: Seen): boolean {
  const known = seen.get(el);
  if (known !== undefined) return known;
  const answer = !styledAs(el, "display", "none") && !el.matches(HIDDEN) && (el.parentElement === null || displayed(el.parentElement, seen));
  seen.set(el, answer);
  return answer;
}

export function visible(el: Element, seen: Seen = new Map()): boolean {
  return displayed(el, seen) && !styledAs(el, "visibility", "hidden");
}

function spoken(el: Element): string {
  let out = "";
  for (const node of el.childNodes) {
    if (node.nodeType === 3) out += node.nodeValue;
    else if (node.nodeType === 1) {
      const child = node as Element;
      if (child.matches("[hidden],[aria-hidden='true'],script,style,input,textarea,select")) continue;
      out += ` ${child.getAttribute("aria-label") ?? child.getAttribute("alt") ?? spoken(child)} `;
    }
  }
  return clean(out);
}

function byIds(el: Element, attribute: string): string {
  const ids = clean(el.getAttribute(attribute)).split(" ").filter(Boolean);
  return clean(ids.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "").join(" "));
}

export function labelText(el: Element): string {
  const labels = [...((el as HTMLInputElement).labels ?? [])];
  const wrapper = el.closest("label");
  if (wrapper && !labels.includes(wrapper)) labels.push(wrapper);
  return clean(labels.map(spoken).join(" "));
}

export function nameOf(el: HTMLElement): string {
  const own = byIds(el, "aria-labelledby") || clean(el.getAttribute("aria-label"));
  if (own) return own;
  const tag = el.tagName;
  if (tag === "INPUT" && ["submit", "button", "reset"].includes((el as HTMLInputElement).type)) {
    return clean((el as HTMLInputElement).value) || ((el as HTMLInputElement).type === "submit" ? "Submit" : "");
  }
  if (["INPUT", "SELECT", "TEXTAREA"].includes(tag)) {
    return labelText(el) || clean(el.getAttribute("title")) || clean(el.getAttribute("placeholder")) || clean(el.getAttribute("alt"));
  }
  return labelText(el) || spoken(el) || clean(el.getAttribute("title"));
}

function kindOf(el: HTMLElement): Kind | null {
  if (el instanceof HTMLInputElement) {
    if (["hidden", "file", "image", "range", "color"].includes(el.type)) return null;
    if (["checkbox", "radio"].includes(el.type)) return "box";
    if (["submit", "button", "reset"].includes(el.type)) return "button";
    return "field";
  }
  if (el.tagName === "TEXTAREA") return "field";
  if (el.tagName === "SELECT") return "list";
  const role = ROLES[el.getAttribute("role") ?? ""];
  if (role) return role;
  return el.tagName === "A" ? "link" : "button";
}

export const isOff = (el: Element) => (el as HTMLButtonElement).disabled === true || el.closest("[aria-disabled='true'],fieldset[disabled]") !== null;

function topDialog(doc: Document): Element | undefined {
  return [...doc.querySelectorAll(`dialog[open],${DIALOG.split(",").slice(1).map((s) => `${s}[aria-modal='true']`).join(",")}`)].filter((el) => visible(el)).at(-1);
}

export function controls(doc: Document): Control[] {
  const dialog = topDialog(doc);
  const names = new Map<string, number>();
  const seen: Seen = new Map();
  const out: Control[] = [];
  for (const el of doc.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (dialog && !dialog.contains(el) && !(dialog.compareDocumentPosition(el) & 4)) continue;
    if (!visible(el, seen)) continue;
    const kind = kindOf(el);
    if (!kind) continue;
    const name = nameOf(el).slice(0, 60).toWellFormed();
    const base = `${kind} ${name ? `"${name}"` : "with no name"}`;
    const count = (names.get(base) ?? 0) + 1;
    names.set(base, count);
    out.push({ key: count > 1 ? `${base} #${count}` : base, kind, name, el, off: isOff(el) });
  }
  return out;
}

export function texts(root: Element, skip = ""): string[] {
  const out: string[] = [];
  const hidden = `${HIDDEN}${skip ? `,${skip}` : ""}`;
  const seen: Seen = new Map();
  const walk = (el: Element) => {
    if (el.matches(hidden) || !displayed(el, seen)) return;
    for (const node of el.childNodes) {
      if (node.nodeType === 3) {
        const text = clean(node.nodeValue);
        if (text) out.push(text.toWellFormed());
      } else if (node.nodeType === 1) walk(node as Element);
    }
  };
  walk(root);
  return out;
}

export const inDialog = (el: Element) => el.closest(DIALOG);
export const hasDialog = (doc: Document) => [...doc.querySelectorAll(DIALOG)].some((el) => visible(el));
export const scopeOf = (el: Element) => el.closest("form") ?? inDialog(el) ?? el.ownerDocument.body;

export function isSubmit(el: HTMLElement): boolean {
  if (el instanceof HTMLButtonElement) return el.type === "submit" && el.form !== null;
  return el instanceof HTMLInputElement && el.type === "submit";
}

export function valuesFor(el: HTMLInputElement | HTMLTextAreaElement, own?: string[]): string[] {
  if (own) return own;
  const type = el instanceof HTMLInputElement ? el.type : "textarea";
  const good: Record<string, string> = {
    email: "ana@example.com",
    number: "7",
    tel: "5550100",
    url: "https://example.com",
    password: "Secret123!",
    date: "2026-01-15",
    time: "10:30",
    month: "2026-01",
    week: "2026-W03",
    "datetime-local": "2026-01-15T10:30",
  };
  if (type === "number") return ["7", "", "0", "-1"];
  if (type === "email") return [good.email!, "", "ana"];
  if (["date", "time", "month", "week", "datetime-local"].includes(type)) return [good[type]!, ""];
  if (good[type]) return [good[type]!, ""];
  return ["Ana", "", "Bo", " ", "7", "<b>Ana</b>", "Ana ".repeat(40).trim()];
}

export function setValue(el: HTMLElement, value: string) {
  const proto = Object.getPrototypeOf(el);
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function press(el: HTMLElement, key: string): boolean {
  const init = { key, code: key, bubbles: true, cancelable: true };
  const go = el.dispatchEvent(new KeyboardEvent("keydown", init));
  el.dispatchEvent(new KeyboardEvent("keyup", init));
  return go;
}

function click(el: HTMLElement) {
  const init = { bubbles: true, cancelable: true, button: 0, detail: 1 };
  const pointer = { ...init, pointerId: 1, pointerType: "mouse", isPrimary: true };
  el.dispatchEvent(new PointerEvent("pointerdown", pointer));
  const focus = el.dispatchEvent(new MouseEvent("mousedown", init));
  if (focus) el.focus();
  el.dispatchEvent(new PointerEvent("pointerup", pointer));
  el.dispatchEvent(new MouseEvent("mouseup", init));
  el.click();
}

export const isEmpty = (el: HTMLElement) =>
  el instanceof HTMLInputElement && ["checkbox", "radio"].includes(el.type) ? !el.checked : (el as HTMLInputElement).value === "";

export interface Driver {
  document: Document;
  pause(): Promise<void>;
  values?: Record<string, string[]>;
}

export async function perform(driver: Driver, action: Action): Promise<void> {
  const doc = driver.document;
  const find = (key: string) => {
    const found = controls(doc).find((control) => control.key === key);
    if (!found) throw new Error(`${key} is not on the page`);
    return found;
  };
  switch (action.do) {
    case "click":
      return click(find(action.on).el);
    case "double click": {
      const { el } = find(action.on);
      click(el);
      await driver.pause();
      if (el.isConnected && !isOff(el) && visible(el)) click(el);
      return;
    }
    case "type":
    case "pick": {
      const { el } = find(action.on);
      el.focus();
      return setValue(el, action.value);
    }
    case "enter": {
      const { el } = find(action.on);
      el.focus();
      const form = (el as HTMLInputElement).form;
      if (!press(el, "Enter") || el.tagName === "TEXTAREA" || !form) return;
      const button = [...form.elements].find((item) => isSubmit(item as HTMLElement)) as HTMLElement | undefined;
      if (button && !isOff(button)) button.click();
      else if (!button && [...form.elements].filter((item) => item.matches("input")).length === 1) form.requestSubmit();
      return;
    }
    case "escape":
      press((doc.activeElement as HTMLElement | null) ?? doc.body, "Escape");
      return;
    case "fill":
      for (const { key, name, kind, el, off } of controls(doc)) {
        if (off || key === action.except || !el.isConnected || !isEmpty(el)) continue;
        if (kind === "field" && !(el as HTMLInputElement).readOnly) {
          el.focus();
          setValue(el, valuesFor(el as HTMLInputElement, driver.values?.[name])[0] ?? "");
        } else if (kind === "list") {
          const option = [...(el as HTMLSelectElement).options].find((item) => item.value && !item.disabled);
          if (option) setValue(el, option.value);
        } else continue;
        await driver.pause();
      }
      return;
  }
}

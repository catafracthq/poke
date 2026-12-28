import { beforeAll, beforeEach, expect, test } from "bun:test";
import { openDom } from "../src/dom.ts";

let page: typeof import("../src/page.ts");
beforeAll(async () => {
  await openDom("http://app.test/");
  page = await import("../src/page.ts");
});
beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const keys = () => page.controls(document).map(({ key, off }) => (off ? `${key} off` : key));
const driver = () => ({ document, pause: async () => {} });

test("names come from labels, aria, text, title and placeholder", () => {
  document.body.innerHTML = `
    <label>Name <input></label><label for="e">Email</label><input id="e">
    <span id="x">Close it</span><button aria-labelledby="x"><svg></svg></button>
    <button><img alt="Trash"></button><button title="More">
    </button><input placeholder="Search"><input type="submit"><button><svg></svg></button>`;
  expect(keys()).toEqual(['field "Name"', 'field "Email"', 'button "Close it"', 'button "Trash"', 'button "More"', 'field "Search"', 'button "Submit"', "button with no name"]);
});

test("same names get a number", () => {
  document.body.innerHTML = "<button>Edit</button><button>Edit</button>";
  expect(keys()).toEqual(['button "Edit"', 'button "Edit" #2']);
});

test("hidden things cannot be poked", () => {
  document.head.innerHTML = "<style>.gone { display: none } .ghost { visibility: hidden }</style>";
  document.body.innerHTML = `
    <button hidden>a</button><div inert><button>b</button></div><div aria-hidden="true"><button>c</button></div>
    <div style="display: none"><button>d</button></div><div class="gone"><button>e</button></div>
    <button class="ghost">f</button><input type="hidden"><button>shown</button>`;
  expect(keys()).toEqual(['button "shown"']);
});

test("off covers disabled, aria-disabled and a disabled fieldset", () => {
  document.body.innerHTML = `<button disabled>a</button><button aria-disabled="true">b</button><fieldset disabled><button>c</button></fieldset>`;
  expect(keys()).toEqual(['button "a" off', 'button "b" off', 'button "c" off']);
});

test("an open modal blocks what is behind it, not what opens above it", () => {
  document.body.innerHTML = `<button>behind</button><div role="dialog" aria-modal="true"><button>inside</button></div><ul role="listbox"><li role="option">above</li></ul>`;
  expect(keys()).toEqual(['button "inside"', 'option "above"']);
});

test("a double click stops when the first click turns the button off", async () => {
  document.body.innerHTML = "<button>Pay</button>";
  const button = document.querySelector("button")!;
  let clicks = 0;
  button.addEventListener("click", () => {
    clicks++;
    button.disabled = true;
  });
  await page.perform(driver(), { do: "double click", on: 'button "Pay"' });
  expect(clicks).toBe(1);
});

test("fill leaves the chosen field empty and keeps what is typed", async () => {
  document.body.innerHTML = `<input aria-label="a" value="kept"><input aria-label="b"><input aria-label="c" type="email"><select aria-label="d"><option value=""></option><option value="1">One</option></select>`;
  await page.perform(driver(), { do: "fill", except: 'field "b"' });
  expect([...document.querySelectorAll<HTMLInputElement>("input,select")].map((el) => el.value)).toEqual(["kept", "", "ana@example.com", "1"]);
});

test("Enter sends a form through its button, and never through a disabled one", async () => {
  document.body.innerHTML = `<form><input aria-label="a"><button>Go</button></form>`;
  let sent = 0;
  document.querySelector("form")!.addEventListener("submit", (event) => {
    event.preventDefault();
    sent++;
  });
  await page.perform(driver(), { do: "enter", on: 'field "a"' });
  expect(sent).toBe(1);
  document.querySelector("button")!.disabled = true;
  await page.perform(driver(), { do: "enter", on: 'field "a"' });
  expect(sent).toBe(1);
});

test("a stylesheet can hide things and show them again", () => {
  document.head.innerHTML = `<style>
    .modal { display: none } .modal.open { display: block }
    .veil { visibility: hidden } .veil .back { visibility: visible }
    p::before { display: none }
    @media (min-width: 100px) { .wide { display: none } }
  </style>`;
  document.body.innerHTML = `
    <div class="modal"><button>Closed</button></div><div class="modal open"><button>Open</button></div>
    <div class="veil"><button>Veiled</button><button class="back">Back</button></div>
    <div class="wide"><button>Wide</button></div>
    <div style="visibility: hidden"><button>Inline</button></div><p><button>Plain</button></p>`;
  expect(keys()).toEqual(['button "Open"', 'button "Back"', 'button "Plain"']);
});

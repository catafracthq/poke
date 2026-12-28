import { beforeAll, expect, test } from "bun:test";
import { openDom } from "../src/dom.ts";
import { Network } from "../src/network.ts";

beforeAll(() => openDom("http://app.test/").catch(() => {}));

const make = (api: any, state?: any) => new Network({ id: "x", mount() {}, api, state });

test("requests wait until someone answers, in any order", async () => {
  const net = make(({ query }: any) => query.q);
  const done: string[] = [];
  const ask = (q: string) => net.fetch(`/s?q=${q}`).then((r) => r.json()).then((text) => done.push(text));
  const both = [ask("a"), ask("b")];
  expect(net.waiting.map(({ query }) => query.q)).toEqual(["a", "b"]);
  await net.finish("answer", 1);
  await both[1];
  await net.finish("answer", 0);
  await both[0];
  expect(done).toEqual(["b", "a"]);
});

test("the fake server keeps its own state and reads JSON bodies", async () => {
  const net = make(({ body }: any, state: string[]) => (state.push(body.name), state), () => []);
  const first = net.fetch("/p", { method: "POST", body: '{"name":"Ana"}' });
  await net.finish("answer", 0);
  expect(await (await first).json()).toEqual(["Ana"]);
});

test("fail is a 500 and cut is a network error", async () => {
  const net = make(() => ({}));
  const failed = net.fetch("/a");
  const cut = net.fetch("/b").catch((error) => error.message);
  await net.finish("fail", 0);
  await net.finish("cut", 0);
  expect((await failed).status).toBe(500);
  expect(await cut).toBe("Failed to fetch");
});

test("an aborted request leaves the queue", async () => {
  const net = make(() => ({}));
  const stop = new AbortController();
  const call = net.fetch("/a", { signal: stop.signal }).catch((error) => error.name);
  stop.abort();
  expect(await call).toBe("AbortError");
  expect(net.waiting).toEqual([]);
});

test("a request the fake server does not know is reported", async () => {
  const net = make(() => undefined);
  const call = net.fetch("/who?x=1");
  await net.finish("answer", 0);
  expect((await call).status).toBe(404);
  expect(net.unknown).toEqual(["GET /who?x=1"]);
});

import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

const get = (path: string) => fetch(path).then((response) => (response.ok ? response.json() : Promise.reject(new Error(path))));

function Orders({ broken }: { broken: boolean }) {
  const [orders, setOrders] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [job, setJob] = useState("");
  useEffect(() => {
    get("/api/me")
      .then(() => get("/api/orders"))
      .then(setOrders)
      .catch(() => setFailed(true));
  }, []);
  const follow = () =>
    get("/api/export")
      .then(({ left }) => (left ? setTimeout(follow, 3000) : setJob("Your file is ready")))
      .catch(() => setJob("The export failed"));
  const start = () => {
    setJob("Preparing your file…");
    void follow();
  };
  const loading = broken ? !orders?.length : !orders;
  return (
    <main>
      <p>{failed ? "The orders did not load" : loading ? "Loading…" : "You have no orders"}</p>
      <button>Rename…</button>
      <button disabled={job.endsWith("…")} onClick={start}>
        Export
      </button>
      <p>{job}</p>
    </main>
  );
}

export default fixture("loading-ends.steps", "stuck", (broken) => <Orders broken={broken} />, {
  state: () => ({ left: 3 }),
  api: ({ path }, state) => (path === "/api/export" ? { left: --state.left } : path === "/api/orders" ? [] : { name: "Ana" }),
  ignore: ["click-does-something"],
});

import { useEffect, useState } from "react";
import { page } from "./kit.tsx";
const data: Record<string, string[]> = { open: ["Fix the roof"], done: ["Paint the wall"], late: ["Pay the rent"] };
function Tasks() {
  const [state, setState] = useState("open");
  const [rows, setRows] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch(`/api/tasks?state=${state}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((x) => { setRows(x); setFailed(false); }).catch(() => setFailed(true));
  }, [state]);
  return (
    <main>
      <div role="tablist">{Object.keys(data).map((s) => <button key={s} role="tab" aria-selected={s === state} onClick={() => setState(s)}>{s}</button>)}</div>
      {failed ? <p role="alert">We could not load the tasks.</p> : !rows ? <p>Loading…</p> : <ul>{rows.map((r) => <li key={r}>{r}</li>)}</ul>}
    </main>
  );
}
export default page("filter", () => <Tasks />, ({ query }) => data[query.state!]);

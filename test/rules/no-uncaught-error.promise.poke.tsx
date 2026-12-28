import { useState } from "react";
import { fixture } from "./kit.tsx";

function Total({ broken }: { broken: boolean }) {
  const [text, setText] = useState("");
  const load = () => {
    const late = new AbortController();
    void fetch("/api/old", { signal: late.signal });
    late.abort();
    const total = fetch(new Request("/api/total")).then((response) => (response.ok ? response.json() : Promise.reject(new Error("no total"))));
    const shown = total.then((data) => setText(`Total ${data.total}`));
    if (!broken) shown.catch(() => setText("The total did not load"));
  };
  return (
    <main>
      <button onClick={load}>Show total</button>
      <p>{text}</p>
    </main>
  );
}

export default fixture("no-uncaught-error.promise", "no-catch", (broken) => <Total broken={broken} />, {
  api: () => ({ total: 3 }),
});

import { useState } from "react";
import { fixture } from "./kit.tsx";

function Report({ broken }: { broken: boolean }) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  async function load() {
    setBusy(true);
    try {
      const response = await fetch("/api/report");
      if (!response.ok) throw new Error();
      setText(`${(await response.json()).total} orders`);
      setBusy(false);
    } catch {
      setText("We could not load the report.");
      if (!broken) setBusy(false);
    }
  }
  return (
    <main>
      <button onClick={load} disabled={busy}>
        Load
      </button>
      {busy && <div aria-busy="true" />}
      <p>{text}</p>
    </main>
  );
}

export default fixture("loading-ends", "stuck", (broken) => <Report broken={broken} />, {
  api: () => ({ total: 3 }),
});

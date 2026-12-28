import { useState } from "react";
import { fixture } from "./kit.tsx";

function Pay({ broken }: { broken: boolean }) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  async function pay() {
    setBusy(true);
    setText("");
    const response = await fetch("/api/pay", { method: "POST", body: JSON.stringify({ amount: 20 }) }).catch(() => null);
    setText(response?.ok ? "Paid" : "The payment failed.");
    setBusy(false);
  }
  return (
    <main>
      <button onClick={pay} disabled={busy && !broken}>
        Pay
      </button>
      <p>{busy ? "Paying…" : text}</p>
    </main>
  );
}

export default fixture("double-click-sends-once", "twice", (broken) => <Pay broken={broken} />, {
  api: () => ({}),
});

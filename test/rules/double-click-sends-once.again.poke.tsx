import { useRef, useState } from "react";
import { fixture } from "./kit.tsx";

function Pay({ broken }: { broken: boolean }) {
  const pressed = useRef(-1000);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  async function pay() {
    if (busy && !broken) return;
    if (Date.now() - pressed.current < 500) return;
    pressed.current = Date.now();
    setBusy(true);
    setText("");
    const response = await fetch("/api/pay", { method: "POST", body: JSON.stringify({ amount: 20 }) }).catch(() => null);
    setText(response?.ok ? "Paid" : "The payment failed.");
    setBusy(false);
  }
  return (
    <main>
      <button onClick={pay} aria-disabled={busy && !broken}>
        Pay
      </button>
      <p>{busy ? "Paying…" : text}</p>
    </main>
  );
}

export default fixture("double-click-sends-once-again", "again", (broken) => <Pay broken={broken} />, {
  api: () => ({}),
});

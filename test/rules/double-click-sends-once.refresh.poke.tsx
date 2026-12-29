import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

function Page({ broken }: { broken: boolean }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    for (const name of ["a", "b"]) {
      fetch(`/api/${name}`)
        .then((response) => (response.ok ? fetch("/api/refresh", { method: "POST" }) : Promise.reject(response.status)))
        .then((response) => setText(response.ok ? "Ready" : "We could not load this page."))
        .catch(() => setText("We could not load this page."));
    }
  }, []);
  async function pay() {
    setSent(true);
    const response = await fetch("/api/pay", { method: "POST" }).catch(() => null);
    setSent(false);
    setText(response?.ok ? "Paid" : "The payment failed.");
  }
  return (
    <main>
      <button onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"}</button>
      <button disabled={sent && !broken} onClick={pay}>
        Pay
      </button>
      <p>{text}</p>
    </main>
  );
}

export default fixture("double-click-sends-once-refresh", "twice", (broken) => <Page broken={broken} />, { api: () => ({}) });

import { useRef, useState } from "react";
import { fixture } from "./kit.tsx";

function Pay({ broken }: { broken: boolean }) {
  const [state, setState] = useState("");
  const busy = useRef(false);
  const pay = async () => {
    if (busy.current && !broken) return;
    busy.current = true;
    setState("Paying");
    const send = (path: string, body: object) => fetch(path, { method: "POST", body: JSON.stringify(body) }).catch(() => null);
    const token = await fetch("/api/token").catch(() => null);
    const paid = token?.ok ? await send("/api/payments", { total: 20 }) : null;
    busy.current = false;
    setState(paid?.ok ? "Paid" : "The payment failed");
  };
  return (
    <main>
      <button onClick={pay}>Pay</button>
      <p>{state}</p>
    </main>
  );
}

export default fixture("double-click-sends-once.token", "pays-twice", (broken) => <Pay broken={broken} />, { api: () => ({ ok: true }) });

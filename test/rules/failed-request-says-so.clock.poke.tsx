import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

function Note({ broken }: { broken: boolean }) {
  const [seconds, setSeconds] = useState(0);
  const [state, setState] = useState("");
  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const save = async () => {
    setState("Saving…");
    const response = await fetch("/api/note", { method: "PUT", body: "{}" }).catch(() => null);
    setState(response?.ok ? "Saved" : broken ? "" : "Saving failed. Try again.");
  };
  return (
    <main>
      <p>Open for {`${seconds} s`}</p>
      <button disabled={state === "Saving…"} onClick={save}>
        Save
      </button>
      <p role="status">{state}</p>
    </main>
  );
}

export default fixture("failed-request-says-so.clock", "silent", (broken) => <Note broken={broken} />, { api: () => ({}) });

import { useState } from "react";
import { page, send } from "./kit.tsx";
interface Msg { id: number; text: string; state: "sending" | "sent" | "failed" }
function Chat() {
  const [all, setAll] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const mark = (id: number, state: Msg["state"]) => setAll((list) => list.map((m) => (m.id === id ? { ...m, state } : m)));
  const post = (m: Msg) => { mark(m.id, "sending"); send("POST", "/api/messages", { text: m.text }).then(() => mark(m.id, "sent"), () => mark(m.id, "failed")); };
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const m: Msg = { id: all.length + 1, text, state: "sending" };
    setAll([...all, m]); setText(""); post(m);
  }
  return (
    <main>
      <ul>{all.map((m) => <li key={m.id}>{m.text} {m.state === "failed" && <button aria-label={`Message ${m.id} failed to send. Retry`} onClick={() => post(m)}><svg /></button>}{m.state === "sending" && <span role="img" aria-label="Sending" />}</li>)}</ul>
      <form onSubmit={submit}><input aria-label="Message" placeholder="Write a message" value={text} onChange={(e) => setText(e.target.value)} /><button>Send</button></form>
    </main>
  );
}
export default page("chat", () => <Chat />, { api: () => ({}) });

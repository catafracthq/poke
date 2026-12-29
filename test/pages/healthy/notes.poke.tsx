import { useEffect, useRef, useState } from "react";
import { page, send } from "./kit.tsx";
function Notes() {
  const [text, setText] = useState("");
  const [state, setState] = useState("");
  const first = useRef(true);
  const turn = useRef(0);
  const save = async () => {
    const mine = ++turn.current;
    setState("Saving…");
    try { await send("PUT", "/api/note", { text }); if (mine === turn.current) setState("Saved"); }
    catch { if (mine === turn.current) setState("Not saved"); }
  };
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setState("Not saved");
    const t = setTimeout(save, 800);
    return () => clearTimeout(t);
  }, [text]);
  return <main><label>Note <textarea value={text} onChange={(e) => setText(e.target.value)} /></label><p role="status">{state}</p>{state === "Not saved" && <button onClick={save}>Save now</button>}</main>;
}
export default page("notes", () => <Notes />, { api: () => ({}) });

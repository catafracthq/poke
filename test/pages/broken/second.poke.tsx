import { useRef, useState } from "react";
import { page, send } from "./kit.tsx";
function Note() {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const told = useRef(false);
  return (
    <main>
      <label>Note <textarea value={text} onChange={(e) => setText(e.target.value)} /></label>
      <p>{note}</p>
      <button disabled={busy} onClick={async () => {
        if (!text.trim()) return setNote("Write a note first.");
        setNote(""); setBusy(true);
        const ok = await send("POST", "/api/notes", { text });
        setBusy(false);
        if (ok) return setNote("Note saved.");
        if (!told.current) setNote("The note was not saved. Try again.");
        told.current = true;
      }}>Save note</button>
    </main>
  );
}
export default page("second", () => <Note />);

import { useState } from "react";
import { page, send } from "./kit.tsx";
function Training() {
  const [at, setAt] = useState(1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main>
      <h2>Slide {at} of 16</h2>
      <p>{note}</p>
      {at < 16 ? <button onClick={() => setAt(at + 1)}>Next</button> : <button disabled={busy} onClick={async () => { setNote(""); setBusy(true); if (await send("POST", "/api/finished")) setNote("Course finished."); setBusy(false); }}>Finish course</button>}
    </main>
  );
}
export default page("stepper", () => <Training />);

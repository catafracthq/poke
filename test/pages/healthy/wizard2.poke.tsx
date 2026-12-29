import { useRef, useState } from "react";
import { page, send } from "./kit.tsx";
function Wizard() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name: "", city: "" });
  const [note, setNote] = useState("");
  const [state, setState] = useState("");
  const draft = () => send("PUT", "/api/draft", form).then(() => setNote(""), () => setNote("Your draft was not saved."));
  const pressed = useRef(-1000);
  function next() {
    if (Date.now() - pressed.current < 500) return;
    pressed.current = Date.now(); void draft(); setStep(step + 1); }
  async function finish() {
    setState("busy");
    try { await send("POST", "/api/orders", form); setState("done"); } catch { setState("error"); }
  }
  if (state === "done") return <main><h1>Thank you</h1></main>;
  return (
    <main>
      <h1>Step {step + 1} of 3</h1>
      <p role="status">{note}</p>
      {step === 0 && <label>Name (optional) <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>}
      {step === 1 && <label>City (optional) <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>}
      {step === 2 && <p>Check your order: {form.name || "no name"}, {form.city || "no city"}</p>}
      {step > 0 && <button disabled={state === "busy"} onClick={() => setStep(step - 1)}>Back</button>}
      {step < 2 ? <button onClick={next}>Next</button> : <button disabled={state === "busy"} onClick={finish}>Place order</button>}
      {state === "error" && <p role="alert">We could not place your order. Try again.</p>}
    </main>
  );
}
export default page("wizard2", () => <Wizard />, { api: () => ({}) });

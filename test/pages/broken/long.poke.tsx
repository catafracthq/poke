import { useState } from "react";
import { page, send } from "./kit.tsx";
const asks = [["Plan", ["Basic", "Pro"]], ["Team size", ["Small", "Big"]], ["Region", ["North", "South"]], ["Billing", ["Monthly", "Yearly"]], ["Support", ["Email", "Phone"]], ["Start", ["Now", "Later"]]] as const;
function Onboarding() {
  const [step, setStep] = useState(0);
  const [got, setGot] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ask = asks[step];
  if (!ask) return (
    <main>
      <h2>Review</h2>
      <p>{Object.values(got).join(", ")}</p>
      <button disabled={busy} onClick={async () => { setNote(""); setBusy(true); if (await send("POST", "/api/plans", got)) setNote("Your plan is ready."); setBusy(false); }}>Finish</button>
      <p>{note}</p>
    </main>
  );
  const [name, options] = ask;
  return (
    <main>
      <h2>{name}</h2>
      <div role="radiogroup" aria-label={name}>{options.map((o) => <button key={o} role="radio" aria-checked={got[name] === o} onClick={() => { setGot({ ...got, [name]: o }); setNote(""); }}>{o}</button>)}</div>
      <p>{note}</p>
      {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
      <button onClick={() => (got[name] ? setStep(step + 1) : setNote(`Choose one: ${name}.`))}>Continue</button>
    </main>
  );
}
export default page("long", () => <Onboarding />);

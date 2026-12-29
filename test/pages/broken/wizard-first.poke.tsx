import { useState } from "react";
import { page, send } from "./kit.tsx";
function Wizard() {
  const [step, setStep] = useState(1);
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return step === 1 ? (
    <form noValidate key="1" onSubmit={(e) => { e.preventDefault(); setStep(2); }}>
      <label>Company <input required value={company} onChange={(e) => setCompany(e.target.value)} /></label>
      <button>Next</button>
    </form>
  ) : (
    <form noValidate key="2" onSubmit={async (e) => {
      e.preventDefault();
      if (!email.includes("@")) return setNote("Write a valid email.");
      setNote(""); setBusy(true);
      setNote((await send("POST", "/api/companies", { company, email })) ? "Company created." : "The company was not created.");
      setBusy(false);
    }}>
      <label>Admin email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <p>{note}</p>
      <button disabled={busy}>Create company</button>
    </form>
  );
}
export default page("wizard-first", () => <Wizard />);

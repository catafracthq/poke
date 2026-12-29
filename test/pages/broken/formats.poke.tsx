import { useState } from "react";
import { page, send } from "./kit.tsx";
function Card() {
  const [form, setForm] = useState({ number: "", expiry: "", cvc: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const field = (key: keyof typeof form, label: string, hint: string) => (
    <label>{label} <input inputMode="numeric" placeholder={hint} aria-invalid={!!errors[key]} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />{errors[key] && <span>{errors[key]}</span>}</label>
  );
  return (
    <form noValidate onSubmit={async (e) => {
      e.preventDefault();
      const wrong: Record<string, string> = {};
      if (!/^\d{16}$/.test(form.number.replace(/\s/g, ""))) wrong.number = "Write the 16 digits of the card";
      if (!/^\d\d\/\d\d$/.test(form.expiry)) wrong.expiry = "Use MM/YY";
      if (!/^\d{3}$/.test(form.cvc)) wrong.cvc = "Write 3 digits";
      setErrors(wrong);
      if (Object.keys(wrong).length) return;
      setBusy(true);
      if (await send("POST", "/api/cards", form)) setNote("Card saved.");
      setBusy(false);
    }}>
      {field("number", "Card number", "1234 1234 1234 1234")}{field("expiry", "Expiry", "MM/YY")}{field("cvc", "CVC", "123")}
      <p>{note}</p>
      <button disabled={busy}>Save card</button>
    </form>
  );
}
export default page("formats", () => <Card />);

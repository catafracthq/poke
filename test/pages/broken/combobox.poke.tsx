import { useState } from "react";
import { page, send } from "./kit.tsx";
const all = ["Peru", "Chile", "Colombia", "Mexico"];
function Ship() {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const hits = all.filter((c) => c.toLowerCase().includes(query.toLowerCase()));
  return (
    <form noValidate onSubmit={async (e) => {
      e.preventDefault();
      if (!country) return setNote("Choose a country from the list.");
      if (!address.trim()) return setNote("Write an address.");
      setNote(""); setBusy(true);
      const ok = await send("POST", "/api/addresses", { country, address });
      setBusy(false);
      if (ok) setNote("Address saved.");
    }}>
      <label>Country <input role="combobox" aria-expanded={open} value={query} onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setCountry(""); setOpen(true); }} /></label>
      {open && (hits.length ? <ul role="listbox">{hits.map((c) => <li key={c} role="option" aria-selected={c === country} onMouseDown={(e) => e.preventDefault()} onClick={() => { setCountry(c); setQuery(c); setOpen(false); }}>{c}</li>)}</ul> : <p>No country found</p>)}
      <label>Address <input value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <p>{note}</p>
      <button disabled={busy}>Save address</button>
    </form>
  );
}
export default page("combobox", () => <Ship />);

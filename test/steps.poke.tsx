import { useState } from "react";
import { createRoot } from "react-dom/client";
import { poke } from "@catafract/poke";

const products = ["Red cable", "Blue cable", "Tape"];

function Order({ broken }: { broken: boolean }) {
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<{ product: string; count: string }[]>([]);
  const [days, setDays] = useState(false);
  const [day, setDay] = useState(1);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const missing = !name.trim() ? "Write a name." : !rows.length ? "Add a product." : rows.some(({ count }) => !(Number(count) > 0)) ? "Write how many." : "";
  async function finish() {
    setBusy(true);
    const response = await fetch("/api/orders", { method: "POST", body: JSON.stringify({ name, rows, day }) }).catch(() => null);
    setBusy(false);
    setText(response?.ok ? "Order sent." : broken ? "" : "The order was not sent.");
  }
  return (
    <main>
      <label>
        Name <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <button onClick={() => setDays(!days)}>{days ? "Close days" : `Day ${day}`}</button>
      {days && Array.from({ length: 20 }, (_, index) => <button key={index} onClick={() => (setDay(index + 1), setDays(false))}>Pick {index + 1}</button>)}
      <label>
        Search <input value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {search && products.filter((product) => product.toLowerCase().includes(search.toLowerCase()) && !rows.some((row) => row.product === product)).map((product) => (
        <button key={product} onClick={() => setRows([...rows, { product, count: "" }])}>
          Add {product}
        </button>
      ))}
      {rows.map((row) => (
        <label key={row.product}>
          How many {row.product} <input type="number" value={row.count} onChange={(event) => setRows(rows.map((other) => (other === row ? { ...row, count: event.target.value } : other)))} />
        </label>
      ))}
      <p>{missing || (busy ? "Sending…" : text)}</p>
      <button disabled={busy || missing !== ""} onClick={finish}>
        Finish
      </button>
    </main>
  );
}

export default poke({
  id: "steps",
  bug: "silent",
  values: { Search: ["cable", "zzz"] },
  mount(root, { bug }) {
    const app = createRoot(root);
    app.render(<Order broken={bug === "silent"} />);
    return () => app.unmount();
  },
  api: () => ({}),
});

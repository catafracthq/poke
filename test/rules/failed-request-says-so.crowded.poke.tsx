import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

interface Supplier {
  id: number;
  name: string;
  email: string;
}

const COLUMNS = ["Name", "Email", "City", "Country", "Orders", "Status"];

function Suppliers({ broken }: { broken: boolean }) {
  const [rows, setRows] = useState<Supplier[] | null>(null);
  const [sort, setSort] = useState("Name");
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const load = () =>
    fetch("/api/suppliers")
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then(setRows)
      .catch(() => setNote("We could not load the suppliers."));
  useEffect(() => void load(), []);
  const wrong = name.trim().length < 2 ? "Write a name." : !email.includes("@") ? "Write an email." : "";
  const toggle = (item: string) => setPicked(picked.includes(item) ? picked.filter((other) => other !== item) : [...picked, item]);
  async function save() {
    setBusy(true);
    setNote("");
    const response = await fetch("/api/suppliers", { method: "POST", body: JSON.stringify({ name, email }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return broken ? undefined : setNote("The supplier was not saved.");
    setOpen(false);
    setName("");
    setEmail("");
    setNote("Supplier saved.");
    void load();
  }
  return (
    <main>
      <nav>
        {["Home", "Orders", "Quotes", "Invoices", "Products", "Users", "Reports", "Settings"].map((item) => (
          <button key={item} aria-pressed={picked.includes(item)} onClick={() => toggle(item)}>
            {item}
          </button>
        ))}
      </nav>
      <p role="status">{note}</p>
      <button onClick={() => setOpen(true)}>New supplier</button>
      <table>
        <thead>
          <tr>
            {COLUMNS.map((item) => (
              <th key={item}>
                <button onClick={() => setSort(sort === item ? `${item} down` : item)}>{item}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(rows ?? []).map((row) => (
            <tr key={row.id}>
              <td>{row.name}</td>
              <td>
                <button onClick={() => toggle(`star ${row.id}`)}>{picked.includes(`star ${row.id}`) ? "Unstar" : "Star"} {row.name}</button>
                <button onClick={() => toggle(`open ${row.id}`)}>{picked.includes(`open ${row.id}`) ? "Hide" : "Show"} {row.name}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Sorted by {sort}</p>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="New supplier">
          <label>
            Name <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            Email <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <p role="alert">{note}</p>
          <p>{wrong || (busy ? "Saving…" : "Ready to save.")}</p>
          <div>
            <button onClick={() => setOpen(false)}>Cancel</button>
            <button disabled={busy || wrong !== ""} onClick={save}>
              Save
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

const names = ["Acero", "Bosque", "Cobre", "Delta", "Estrella", "Faro", "Granito", "Hierro", "Isla", "Jade", "Kilo", "Luna"];

export default fixture("failed-request-says-so-crowded", "silent", (broken) => <Suppliers broken={broken} />, {
  maxSteps: 16,
  state: () => names.map((name, index) => ({ id: index + 1, name, email: `${name.toLowerCase()}@example.com` })),
  api({ method, path, body }, state) {
    if (path !== "/api/suppliers") return;
    if (method === "GET") return state;
    state.push({ id: state.length + 1, ...body });
    return { id: state.length };
  },
});

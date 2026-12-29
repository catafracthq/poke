import { useEffect, useState } from "react";
import { page, send } from "./kit.tsx";
function Files() {
  const [rows, setRows] = useState([{ id: 1, name: "Budget" }, { id: 2, name: "Photos" }]);
  const [ask, setAsk] = useState<{ id: number; name: string } | null>(null);
  const [toast, setToast] = useState("");
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === "Escape" && setAsk(null); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);
  async function remove(row: { id: number; name: string }) {
    setAsk(null);
    setRows((all) => all.filter((r) => r.id !== row.id));
    try { await send("DELETE", `/api/files/${row.id}`); setToast(`${row.name} deleted`); }
    catch { setRows((all) => [...all, row].sort((a, b) => a.id - b.id)); setToast(`${row.name} could not be deleted`); }
  }
  return (
    <main>
      <h1>Files</h1>
      {rows.length ? <ul>{rows.map((r) => <li key={r.id}>{r.name} <button aria-label={`Delete ${r.name}`} onClick={() => setAsk(r)}>Delete</button></li>)}</ul> : <p>No files</p>}
      {ask && <div role="dialog" aria-modal="true" aria-label="Delete file"><p>Delete {ask.name}?</p><div><button onClick={() => setAsk(null)}>Cancel</button><button onClick={() => remove(ask)}>Delete</button></div></div>}
      <p role="status">{toast}</p>
    </main>
  );
}
export default page("confirm", () => <Files />, { api: () => ({}) });

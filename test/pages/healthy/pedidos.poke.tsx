import { useEffect, useState } from "react";
import { page, send } from "./kit.tsx";
function Pedidos() {
  const [rows, setRows] = useState<string[] | null>(null);
  const [error, setError] = useState(false);
  const load = () => { setError(false); send("GET", "/api/pedidos").then(setRows, () => setError(true)); };
  useEffect(load, []);
  return (
    <main>
      <h1>Pedidos</h1>
      {error ? <div role="alert"><p>No pudimos obtener tus pedidos.</p><button onClick={load}>Reintentar</button></div>
        : !rows ? <p>Cargando…</p> : rows.length ? <ul>{rows.map((r) => <li key={r}>{r}</li>)}</ul> : <p>Aún no hay pedidos.</p>}
    </main>
  );
}
export default page("pedidos", () => <Pedidos />, { api: () => ["Mesa", "Silla"] });

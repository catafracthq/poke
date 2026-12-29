import { useState } from "react";
import { page, send } from "./kit.tsx";
function Settings() {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState("");
  async function toggle() {
    const next = !on;
    setOn(next);
    setNote("");
    try { await send("PATCH", "/api/settings", { newsletter: next }); setNote("Guardado"); }
    catch { setOn(!next); setNote("No se pudo guardar el cambio."); }
  }
  return <main><h1>Ajustes</h1><label><input type="checkbox" checked={on} onChange={toggle} /> Recibir novedades</label><p role="status">{note}</p></main>;
}
export default page("settings", () => <Settings />, { api: () => ({}) });

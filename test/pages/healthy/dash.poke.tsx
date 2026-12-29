import { useEffect, useState } from "react";
import { page } from "./kit.tsx";
function Dashboard() {
  const [data, setData] = useState<{ sales: number; orders: string[] } | null>(null);
  const [error, setError] = useState("");
  async function load() {
    setError("");
    try {
      const [sales, orders] = await Promise.all([fetch("/api/sales"), fetch("/api/orders")]);
      if (!sales.ok || !orders.ok) throw new Error();
      setData({ sales: (await sales.json()).total, orders: await orders.json() });
    } catch {
      setError("We couldn't load your dashboard.");
    }
  }
  useEffect(() => void load(), []);
  if (error) return <main><p role="alert">{error}</p><button onClick={load}>Try again</button></main>;
  if (!data) return <main><p>Loading…</p></main>;
  return <main><h1>Sales: {data.sales}</h1><ul>{data.orders.map((o) => <li key={o}>{o}</li>)}</ul></main>;
}
export default page("dash", () => <Dashboard />, { api: ({ path }) => (path === "/api/sales" ? { total: 120 } : ["Lamp", "Chair"]) });

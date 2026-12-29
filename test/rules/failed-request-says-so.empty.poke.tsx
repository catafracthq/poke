import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

function Orders({ broken }: { broken: boolean }) {
  const [orders, setOrders] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/orders")
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then(setOrders)
      .catch(() => (broken ? setOrders([]) : setFailed(true)));
  }, []);
  if (failed) return <p>No connection to the server.</p>;
  if (!orders) return <p>Loading…</p>;
  return orders.length ? <ul>{orders.map((order) => <li key={order}>{order}</li>)}</ul> : <p>You have no orders.</p>;
}

export default fixture("failed-request-says-so-empty", "empty", (broken) => <Orders broken={broken} />, {
  api: () => ["A-1", "A-2"],
});

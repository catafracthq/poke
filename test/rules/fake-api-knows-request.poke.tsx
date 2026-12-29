import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

function Total({ broken }: { broken: boolean }) {
  const [text, setText] = useState("Loading…");
  useEffect(() => {
    fetch(broken ? "/api/totals" : "/api/total")
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then(({ total }) => setText(`Total: ${total}`))
      .catch(() => setText("We could not load the total."));
  }, []);
  return <p>{text}</p>;
}

export default fixture("fake-api-knows-request", "unknown", (broken) => <Total broken={broken} />, {
  api: ({ path }) => (path === "/api/total" ? { total: 3 } : undefined),
});

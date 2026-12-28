import { useState } from "react";
import { fixture } from "./kit.tsx";

function List({ broken }: { broken: boolean }) {
  const [items, setItems] = useState<string[] | null>(["one"]);
  return (
    <main>
      <button onClick={() => setItems(null)}>Clear</button>
      <button onClick={() => setItems(["one"])}>Reset</button>
      <p>{broken ? items!.length : (items?.length ?? 0)} items</p>
    </main>
  );
}

export default fixture("no-uncaught-error", "crash", (broken) => <List broken={broken} />);

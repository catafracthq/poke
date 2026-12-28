import { useState } from "react";
import { fixture } from "./kit.tsx";

function Menu({ broken }: { broken: boolean }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  return (
    <main>
      <button onClick={() => broken || setOpen(!open)}>Help</button>
      <button onClick={() => setFilter(filter ? "" : "mine")}>Mine</button>
      <button onClick={() => setFilter("")}>Clear filter</button>
      <p>{filter}</p>
      {open && <p>Call us</p>}
    </main>
  );
}

export default fixture("click-does-something", "dead", (broken) => <Menu broken={broken} />);

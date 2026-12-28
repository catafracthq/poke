import { useState } from "react";
import { fixture } from "./kit.tsx";

function Sheet({ broken }: { broken: boolean }) {
  const [rows, setRows] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [done, setDone] = useState(false);
  const problem = !name.trim() ? "Write a name." : rows.length === 0 ? "Add one product." : null;
  if (done) return <p>Created</p>;
  return (
    <div role="dialog" aria-modal="true" aria-label="New order">
      <h2>New order</h2>
      <div>
        <label>
          Name <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <button onClick={() => setRows([...rows, "Row"])}>Add product</button>
        <ul>
          {rows.map((row, index) => (
            <li key={index}>
              {row} {index + 1}
            </li>
          ))}
        </ul>
      </div>
      <div>
        {problem && (!broken || name.trim()) && <span>{problem}</span>}
        <div>
          <button onClick={() => (setRows([]), setName(""), setDone(true))}>Cancel</button>
          <button disabled={problem !== null} onClick={() => setDone(true)}>
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

export default fixture("blocked-button-says-why", "silent", (broken) => <Sheet broken={broken} />);

import { useState } from "react";
import { fixture } from "./kit.tsx";

function Form({ broken }: { broken: boolean }) {
  const [name, setName] = useState("");
  const [sent, setSent] = useState(false);
  const [note, setNote] = useState("");
  if (sent) return <p>Saved</p>;
  return (
    <form onSubmit={(event) => (event.preventDefault(), setSent(true))}>
      <label>
        Name <input required aria-invalid={!broken && !name ? true : undefined} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>
        Note <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button disabled={!name}>Save</button>
    </form>
  );
}

export default fixture("blocked-button-says-why-red", "plain", (broken) => <Form broken={broken} />);

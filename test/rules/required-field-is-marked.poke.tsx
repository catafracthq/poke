import { useState } from "react";
import { fixture } from "./kit.tsx";

function Contact({ broken }: { broken: boolean }) {
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const wrong = tried && !name.trim();
  if (sent) return <p>Sent</p>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (name.trim()) setSent(true);
      }}
    >
      <label>
        Name * <input value={name} aria-invalid={wrong && !broken} onChange={(event) => setName(event.target.value)} />
      </label>
      {tried && <p>Check the form</p>}
      <button>Send</button>
    </form>
  );
}

export default fixture("required-field-is-marked", "unmarked", (broken) => <Contact broken={broken} />, {
  ignore: ["click-does-something"],
});

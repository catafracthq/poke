import { useState } from "react";
import { fixture } from "./kit.tsx";

function Contact({ broken }: { broken: boolean }) {
  const [state, setState] = useState("");
  return (
    <form
      noValidate={broken}
      onSubmit={async (event) => {
        event.preventDefault();
        setState("Working");
        const response = await fetch("/api/contact", { method: "POST", body: "{}" }).catch(() => null);
        setState(response?.ok ? "Thank you" : "It did not work");
      }}
    >
      <label>
        Name <input required />
      </label>
      <button disabled={state === "Working"}>Send</button>
      <p>{state}</p>
    </form>
  );
}

export default fixture("required-field-is-sent", "sent-empty", (broken) => <Contact broken={broken} />, {
  api: () => ({}),
});

import { useState } from "react";
import { fixture } from "./kit.tsx";

function Search({ broken }: { broken: boolean }) {
  const [text, setText] = useState("");
  return (
    <main>
      <input aria-label="Search" value={text} onChange={(event) => setText(event.target.value)} />
      {text && (
        <button aria-label={broken ? undefined : "Clear search"} onClick={() => setText("")}>
          <svg />
        </button>
      )}
      <p>Results for {text}</p>
    </main>
  );
}

export default fixture("control-has-name", "no-name", (broken) => <Search broken={broken} />);

import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

function Search({ broken }: { broken: boolean }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState("");
  useEffect(() => {
    if (!text) return setFound("");
    let old = false;
    const timer = setTimeout(async () => {
      const response = await fetch(`/api/search?q=${encodeURIComponent(text)}`).catch(() => null);
      if (old && !broken) return;
      setFound(response?.ok ? (await response.json()).found : "The search failed.");
    }, 200);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [text]);
  return (
    <main>
      <input aria-label="Search" value={text} onChange={(event) => setText(event.target.value)} />
      <p>{found}</p>
    </main>
  );
}

export default fixture("late-answer-is-ignored", "race", (broken) => <Search broken={broken} />, {
  api: ({ query }) => ({ found: `Results for ${query.q}` }),
});

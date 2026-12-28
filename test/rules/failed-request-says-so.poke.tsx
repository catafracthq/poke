import { useEffect, useState } from "react";
import { fixture } from "./kit.tsx";

function People({ broken }: { broken: boolean }) {
  const [people, setPeople] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    fetch("/api/people")
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then(setPeople)
      .catch(() => setFailed(true));
  }, [round]);
  if (failed && !broken) {
    return (
      <main>
        <p role="alert">We could not load the people.</p>
        <button onClick={() => (setFailed(false), setRound(round + 1))}>Try again</button>
      </main>
    );
  }
  if (!people) return <p>Loading…</p>;
  return <ul>{people.map((name) => <li key={name}>{name}</li>)}</ul>;
}

export default fixture("failed-request-says-so", "silent", (broken) => <People broken={broken} />, {
  api: () => ["Ana", "Bo"],
});

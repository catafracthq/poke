import { useRef, useState } from "react";
import { fixture } from "./kit.tsx";

function Person({ broken }: { broken: boolean }) {
  const [person, setPerson] = useState("");
  const [team, setTeam] = useState("");
  const last = useRef("");
  const pick = (id: string) => {
    last.current = id;
    const load = (path: string, show: (text: string) => void) =>
      fetch(path)
        .then((response) => (response.ok ? response.json() : { name: `${path} did not load` }))
        .catch(() => ({ name: `${path} did not load` }))
        .then(({ name }) => (broken || last.current === id) && show(name));
    void load(`/api/people/${id}`, setPerson);
    void load(`/api/teams?person=${id}`, setTeam);
  };
  return (
    <main>
      <label>
        Person
        <select onChange={(event) => pick(event.target.value)}>
          <option value="1">First</option>
          <option value="2">Second</option>
          <option value="3">Third</option>
        </select>
      </label>
      <p>{person}</p>
      <p>{team}</p>
    </main>
  );
}

export default fixture("late-answer-is-ignored.path", "no-guard", (broken) => <Person broken={broken} />, {
  api: ({ path, query }) => ({ name: `Details of ${path} ${query.person ?? ""}` }),
});

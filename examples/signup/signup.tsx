import { useState } from "react";
import "./signup.css";

export function Signup({ bug }: { bug?: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const problems = {
    name: name.trim() ? null : "Write your name.",
    email: /^\S+@\S+$/.test(email) ? null : "Write a real email.",
  };
  const showName = problems.name && bug !== "hidden-reason";

  async function save() {
    setState("saving");
    const response = await fetch("/api/people", { method: "POST", body: JSON.stringify({ name, email }) }).catch(() => null);
    setState(response?.ok ? "saved" : "failed");
  }

  if (state === "saved") return <p role="status">Welcome, {name}!</p>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h1>Sign up</h1>
      <div>
        <label htmlFor="name">Name</label>
        <input id="name" value={name} aria-invalid={Boolean(showName)} aria-describedby="name-problem" onChange={(event) => setName(event.target.value)} />
        {showName && (
          <p id="name-problem" className="problem">
            {problems.name}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          value={email}
          aria-invalid={Boolean(problems.email)}
          aria-describedby="email-problem"
          onChange={(event) => setEmail(event.target.value)}
        />
        {problems.email && (
          <p id="email-problem" className="problem">
            {problems.email}
          </p>
        )}
      </div>
      {state === "failed" && bug !== "silent-failure" && (
        <p role="alert" className="problem">
          We could not save. Try again.
        </p>
      )}
      <button disabled={Boolean(problems.name || problems.email) || (state === "saving" && bug !== "double-send")}>{state === "saving" ? "Saving…" : "Save"}</button>
    </form>
  );
}

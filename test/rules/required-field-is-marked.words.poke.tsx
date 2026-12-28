import { useState, type FormEvent } from "react";
import { fixture } from "./kit.tsx";

function Post({ broken }: { broken: boolean }) {
  const [title, setTitle] = useState("");
  const [tried, setTried] = useState(false);
  const [state, setState] = useState("");
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const draft = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "draft";
    if (!draft) setTried(true);
    if (!draft && !title) return;
    setState("Working");
    const response = await fetch(draft ? "/api/drafts" : "/api/posts", { method: "POST", body: JSON.stringify({ title }) }).catch(() => null);
    setState(response?.ok ? "Saved" : "It was not saved");
  };
  return (
    <form noValidate onSubmit={send}>
      <label htmlFor="title">Title</label>
      <input id="title" required value={title} onChange={(event) => setTitle(event.target.value)} />
      {tried && !title && <p>{broken ? "Check the form" : "This field is required"}</p>}
      <button disabled={state === "Working"}>Publish</button>
      <button disabled={state === "Working"} value="draft" formNoValidate>
        Save draft
      </button>
      <p>{state}</p>
    </form>
  );
}

export default fixture("required-field-is-marked.words", "vague", (broken) => <Post broken={broken} />, { api: () => ({}) });

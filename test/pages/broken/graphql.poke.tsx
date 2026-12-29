import { useState } from "react";
import { page } from "./kit.tsx";
const gql = (operationName: string, variables: unknown) => fetch("/graphql", { method: "POST", body: JSON.stringify({ operationName, query: `mutation ${operationName}`, variables }) }).then((r) => r.ok, () => false);
function Team() {
  const [liked, setLiked] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  return (
    <main>
      <button disabled={busy} onClick={async () => { setBusy(true); setLiked(""); setLiked((await gql("FollowTeam", {})) ? "You follow this team." : "We could not follow the team."); setBusy(false); }}>Follow</button>
      <p>{liked}</p>
      <button onClick={() => setOpen(!open)}>Invite a person</button>
      {open && <form noValidate onSubmit={async (e) => {
        e.preventDefault();
        if (!email.includes("@")) return setNote("Write a valid email.");
        setNote("");
        if (await gql("InvitePerson", { email })) setNote("Invitation sent.");
      }}>
        <label>Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <p>{note}</p>
        <button>Send invitation</button>
      </form>}
    </main>
  );
}
export default page("graphql", () => <Team />, ({ body }) => ({ data: { [body.operationName]: true } }));

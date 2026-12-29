import { useState } from "react";
import { createRoot } from "react-dom/client";
import { poke } from "@catafract/poke";

const messages: string[] = [];

function Page() {
  const [, again] = useState(0);
  async function save() {
    const response = await fetch("/api/save", { method: "POST" }).catch(() => null);
    if (!response?.ok) messages.splice(0, 1, "Could not save");
    again(Math.random());
  }
  return (
    <main>
      <button onClick={save}>Save</button>
      <p>{messages.join(" ")}</p>
    </main>
  );
}

export default poke({
  id: "leak",
  values: { Nmae: ["Ana"] },
  ignore: ["double-click-sends-once", "click-does-something"],
  mount(root) {
    const app = createRoot(root);
    app.render(<Page />);
    return () => app.unmount();
  },
  api: () => ({}),
});

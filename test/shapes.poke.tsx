import { createRoot } from "react-dom/client";
import { poke } from "@catafracthq/poke";

const cover = { position: "absolute", left: 0, top: 0, width: 300, height: 40 } as const;
const covered = (
  <div style={{ position: "relative", height: 40 }}>
    <p style={{ margin: 0 }}>Too low to see</p>
    <button style={cover}>Save</button>
  </div>
);
const fine = (
  <>
    <div style={{ position: "relative" }}>
      <h2>Card title</h2>
      <a href="#card" aria-label="Open the card" style={{ position: "absolute", inset: 0 }} />
    </div>
    <div style={{ height: 40, overflow: "auto" }}>{["one", "two", "three", "four", "five"].map((row) => <p key={row}>Row {row}</p>)}</div>
    <p>Under the list</p>
    <details>
      <summary>More</summary>
      <p>Closed words</p>
    </details>
    <label>
      Email <input aria-invalid="true" style={{ border: "3px solid red" }} />
    </label>
  </>
);

function Page({ bug }: { bug?: string }) {
  if (bug === "crash" && !navigator.userAgent.includes("HappyDOM")) throw new Error("only in a browser");
  return bug === "low" ? <main style={{ paddingTop: 1500 }}>{covered}</main> : <main>{fine}</main>;
}

export default poke({
  id: "shapes",
  mount(root, { bug }) {
    const app = createRoot(root);
    app.render(<Page bug={bug} />);
    return () => app.unmount();
  },
});

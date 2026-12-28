import { useRef } from "react";
import { fixture } from "./kit.tsx";

function save() {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["a,b"], { type: "text/csv" }));
  link.download = "orders.csv";
  link.click();
}

function Tools({ broken }: { broken: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  return (
    <main>
      <div ref={list}>Photos</div>
      <button onClick={() => list.current!.scrollBy({ left: 300 })}>More photos</button>
      <button onClick={() => window.scrollTo({ top: 0 })}>Up</button>
      <button onClick={() => history.back()}>Back</button>
      <button onClick={() => location.reload()}>Reload</button>
      <button onClick={save}>Download</button>
      <button popoverTarget="help">Help</button>
      <div id="help" popover="auto">
        Write to us
      </div>
      <a href="#">Back to top</a>
      {broken && <a href="#">Forgot password?</a>}
    </main>
  );
}

export default fixture("click-does-something.quiet", "dead-link", (broken) => <Tools broken={broken} />);

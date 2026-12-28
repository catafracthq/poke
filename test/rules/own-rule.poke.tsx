import { useState } from "react";
import { fixture } from "./kit.tsx";

function Cart({ broken }: { broken: boolean }) {
  const [count, setCount] = useState(0);
  return (
    <main>
      <button onClick={() => setCount(count + 1)}>Add</button>
      <button onClick={() => setCount(broken ? count - 1 : Math.max(0, count - 1))}>Remove</button>
      <output>{count}</output>
    </main>
  );
}

export default fixture("own-rule", "negative", (broken) => <Cart broken={broken} />, {
  rules: {
    "own-rule": ({ root }) => (Number(root.querySelector("output")!.textContent) < 0 ? "the cart has fewer than 0 things" : null),
  },
});

import { useState } from "react";
import { fixture } from "./kit.tsx";

function Copy({ broken }: { broken: boolean }) {
  const [text, setText] = useState("Copy");
  const copy = () => {
    setText("Copied");
    setTimeout(() => {
      if (broken) throw new Error("the label is gone");
      setText("Copy");
    }, 300);
  };
  return <button onClick={copy}>{text}</button>;
}

export default fixture("no-uncaught-error.timer", "throws", (broken) => <Copy broken={broken} />);

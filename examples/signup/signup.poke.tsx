import { createRoot } from "react-dom/client";
import { poke } from "@catafracthq/poke";
import { Signup } from "./signup.tsx";

export default poke({
  id: "signup",
  bug: "hidden-reason",
  mount(root, { bug }) {
    const app = createRoot(root);
    app.render(
      <div className={`signup ${bug ?? ""}`}>
        <Signup bug={bug} />
      </div>,
    );
    return () => app.unmount();
  },
  api(request) {
    if (request.method === "POST" && request.path === "/api/people") return { id: 1 };
  },
});

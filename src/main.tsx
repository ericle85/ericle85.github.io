import { createRoot } from "react-dom/client";
import App from "./components/app";
import { flushDrafts } from "./lib/store";
import "./fonts.css";
import "./styles.css";

const root = document.querySelector("#root");
if (root === null) {
    throw new Error("index.html must contain #root");
}
createRoot(root).render(<App />);

globalThis.addEventListener("pagehide", flushDrafts);
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        flushDrafts();
    }
});

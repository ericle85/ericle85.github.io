import { createRoot } from "react-dom/client";
import App from "./components/app";
import "./fonts.css";
import "./styles.css";

const root = document.querySelector("#root");
if (root) {
    createRoot(root).render(<App />);
}

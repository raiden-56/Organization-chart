import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "@xyflow/react/dist/style.css";
import App from "./App.tsx";

// Paper is white, so a dark page would print pale text on it.
const page = document.documentElement;
let screen: string | null = null;
window.addEventListener("beforeprint", () => { screen = page.getAttribute("data-theme"); page.setAttribute("data-theme", "light"); });
window.addEventListener("afterprint", () => { if (screen) page.setAttribute("data-theme", screen); });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Shell } from "./os/ui/Shell";
import "./styles/theme.css";
import "./styles/shell.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Shell />
  </StrictMode>,
);

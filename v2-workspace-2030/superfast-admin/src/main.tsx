import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./style.css";
import { desktop } from "./desktop";
import { authorize } from "./api";

async function start() {
  if (desktop()) authorize(await desktop()!.session());
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();

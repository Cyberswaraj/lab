import type { AppManifest } from "../../os/types";
import { MeshApp } from "./MeshApp";
import "./mesh.css";

const app: AppManifest = {
  id: "mesh-lab",
  name: "Mesh Lab",
  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M6 7h12M5.5 9.5 10 17m8.5-7.5L14 17M12 17v-5" />
    <circle cx="4" cy="7" r="2" /><circle cx="20" cy="7" r="2" />
    <path d="m12 16 3 3-3 3-3-3zM12 7l2 2-2 2-2-2z" />
  </svg>,
  component: MeshApp,
  defaultSize: { width: 810, height: 680 },
  singleInstance: true,
  order: 87,
};

export default app;

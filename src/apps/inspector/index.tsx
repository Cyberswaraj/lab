import type { AppManifest } from "../../os/types";
import { InspectorApp } from "./Inspector";
import "./inspector.css";

/** Magnifier over a relay "stack": the Relay Inspector. 24x24, currentColor. */
const InspectorIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 5h11M3 10h7M3 15h5" />
    <circle cx="15.5" cy="14.5" r="4.5" />
    <path d="M18.8 17.8L22 21" />
    <path d="M13.5 14.5h4M15.5 12.5v4" />
  </svg>
);

const inspector: AppManifest = {
  id: "inspector",
  name: "Relay Inspector",
  icon: <InspectorIcon />,
  component: InspectorApp,
  defaultSize: { width: 1100, height: 700 },
  singleInstance: true,
  order: 85,
};

export default inspector;

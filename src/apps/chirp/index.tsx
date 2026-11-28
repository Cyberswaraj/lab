import type { AppManifest } from "../../os/types";
import { ChirpApp } from "./ChirpApp";
import { ChirpIcon } from "./icon";
import "./chirp.css";

const chirp: AppManifest = {
  id: "chirp",
  name: "Chirp",
  icon: <ChirpIcon />,
  component: ChirpApp,
  defaultSize: { width: 1000, height: 680 },
  singleInstance: true,
  order: 80,
};

export default chirp;

import type { AppManifest } from "../../os/types";
import { MailIcon } from "./icons";
import { MailApp } from "./MailApp";
import "./mail.css";

const mail: AppManifest = {
  id: "mail",
  name: "Mail",
  icon: <MailIcon />,
  component: MailApp,
  defaultSize: { width: 1000, height: 620 },
  singleInstance: true,
  order: 60,
};

export default mail;

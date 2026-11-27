import type { AppManifest } from "../../os/types";
import { BitcoinIcon } from "./icon";
import { WalletApp } from "./WalletApp";
import "./wallet.css";

const wallet: AppManifest = {
  id: "wallet",
  name: "Wallet",
  icon: <BitcoinIcon />,
  component: WalletApp,
  defaultSize: { width: 920, height: 640 },
  singleInstance: true,
  order: 70,
};

export default wallet;

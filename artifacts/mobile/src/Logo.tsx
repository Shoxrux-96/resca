import { Image } from "react-native";

import source from "../assets/logo.png";
import { tr } from "./i18n";

/** Saytdagi public/logo.png bilan bir xil. */
export function Logo({ height }: { height: number }) {
  return <Image source={source} accessibilityLabel={tr("Resca POS logotipi")} resizeMode="contain" style={{ height, width: height * (600 / 320) }} />;
}

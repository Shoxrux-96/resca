import JsBarcode from "jsbarcode";
import { Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { tr } from "./i18n";

// Faqat hisoblash qismi: brauzer chizish funksiyalari kerak emas
const QR = require("qrcode/lib/core/qrcode") as typeof import("qrcode");

function bars(code: string) {
  const out: { encodings?: { data: string }[] } = {};
  JsBarcode(out, code, { format: "CODE128" });
  return (out.encodings ?? []).map(e => e.data).join("");
}

function draw(code: string, type: "barcode" | "qrcode") {
  if (type === "barcode") {
    const data = bars(code);
    const d = [...data].map((bit, i) => (bit === "1" ? `M${i + 10} 0h1v60h-1z` : "")).join("");
    return (
      <Svg width="100%" height={90} viewBox={`0 0 ${data.length + 20} 60`} preserveAspectRatio="none">
        <Path d={d} fill="#000" />
      </Svg>
    );
  }
  const { size, data } = QR.create(code).modules;
  let d = "";
  data.forEach((bit, i) => { if (bit) d += `M${(i % size) + 2} ${Math.floor(i / size) + 2}h1v1h-1z`; });
  return (
    <Svg width={200} height={200} viewBox={`0 0 ${size + 4} ${size + 4}`}>
      <Rect width={size + 4} height={size + 4} fill="#fff" />
      <Path d={d} fill="#000" />
    </Svg>
  );
}

export function CodePreview({ code, type }: { code: string; type: "barcode" | "qrcode" }) {
  let drawing;
  try {
    drawing = draw(code, type); // yaroqsiz belgilar shu yerda ushlanadi
  } catch {
    return <Text style={{ color: "#B91C1C" }}>{tr("Bu matndan kod chizib bo'lmaydi")}</Text>;
  }
  return (
    <View style={{ backgroundColor: "#fff", borderRadius: 10, padding: 10, alignItems: "center", gap: 6 }}>
      {drawing}
      <Text style={{ color: "#000" }}>{code}</Text>
    </View>
  );
}

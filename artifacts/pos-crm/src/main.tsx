import { createRoot } from "react-dom/client";
import { installApiFetch } from "./lib/http";
import { loadLanguage } from "./lib/i18n";
import "./index.css";

installApiFetch();
// Avval til, keyin sahifalar. Lug'at yuklanmasa, sayt o'zbekcha ochiladi
loadLanguage().catch(() => {}).then(() => import("./App")).then(({ default: App }) => {
  createRoot(document.getElementById("root")!).render(<App />);
});

import { useEffect } from "react";

/** index.css dagi `html[data-panel]` ranglarini sahifa ochiq turganda yoqadi. */
export function useThemeColors() {
  useEffect(() => {
    document.documentElement.setAttribute("data-panel", "");
    return () => document.documentElement.removeAttribute("data-panel");
  }, []);
}

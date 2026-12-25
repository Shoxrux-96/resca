import { formatMoney } from "@/lib/money";
import { useEffect, useRef } from "react";
import {
  Chart, LineController, BarController, LineElement, BarElement, PointElement,
  CategoryScale, LinearScale, Filler, Legend, Tooltip,
  type ChartConfiguration,
} from "chart.js";

Chart.register(
  LineController, BarController, LineElement, BarElement, PointElement,
  CategoryScale, LinearScale, Filler, Legend, Tooltip,
);

export const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
export const MONTHS_SHORT = ["Yan", "Fev", "Mar", "Apr", "May", "Iyn", "Iyl", "Avg", "Sen", "Okt", "Noy", "Dek"];

export const fmt = formatMoney;
export { compact } from "@/lib/money";

// Ranglar yorug' va tungi fonda alohida tekshirilgan
export const PALETTE = {
  light: { revenue: "#d95a04", profit: "#2a78d6", neutral: "#7b8494", text: "#4b5563", grid: "#d3dae8", surface: "#ecf0f9", series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"] },
  dark: { revenue: "#e0661a", profit: "#3987e5", neutral: "#838c9c", text: "#a3acba", grid: "#333b47", surface: "#212730", series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"] },
};

export function ChartCanvas({ config, label, className }: { config: ChartConfiguration; label: string; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = new Chart(ref.current, config);
    return () => chart.destroy();
  }, [config]);
  return <div className={`relative ${className}`}><canvas ref={ref} role="img" aria-label={label} /></div>;
}

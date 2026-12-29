import { formatMoney } from "@/lib/money";
import { useEffect, useRef } from "react";
import {
  Chart, LineController, BarController, LineElement, BarElement, PointElement,
  CategoryScale, LinearScale, Filler, Legend, Tooltip,
  type ChartConfiguration,
} from "chart.js";
import { tr } from "@/lib/i18n";

Chart.register(
  LineController, BarController, LineElement, BarElement, PointElement,
  CategoryScale, LinearScale, Filler, Legend, Tooltip,
);

export const MONTHS = [tr("Yanvar"), tr("Fevral"), tr("Mart"), tr("Aprel"), tr("May"), tr("Iyun"), tr("Iyul"), tr("Avgust"), tr("Sentabr"), tr("Oktabr"), tr("Noyabr"), tr("Dekabr")];
export const MONTHS_SHORT = [tr("Yan"), tr("Fev"), tr("Mar"), tr("Apr"), tr("May"), tr("Iyn"), tr("Iyl"), tr("Avg"), tr("Sen"), tr("Okt"), tr("Noy"), tr("Dek")];

export const fmt = formatMoney;
export { compact } from "@/lib/money";

// Ranglar yorug' va tungi fonda alohida tekshirilgan
export const PALETTE = {
  light: { revenue: "#ff0000", profit: "#2a78d6", neutral: "#7b8494", text: "#4b5563", grid: "#d3dae8", surface: "#ecf0f9", series: ["#257de0", "#ff0000", "#00b894", "#f2a600", "#ee7fac"] },
  dark: { revenue: "#ff0000", profit: "#3987e5", neutral: "#838c9c", text: "#a3acba", grid: "#333b47", surface: "#212730", series: ["#338ced", "#ff0000", "#00a888", "#f0b429", "#f28ab8"] },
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

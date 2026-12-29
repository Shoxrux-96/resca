import { formatNumber, type Amount } from "@/lib/money";
import { tr } from "@/lib/i18n";

/**
 * Kartadagi umumiy summa. Uzun son kartaga sig'guncha kichrayadi; eng kichik o'lchamda ham
 * sig'masa, kasr qismi yangi qatorga tushadi. Hech qachon qirqilmaydi.
 */
export function Money({ value, className = "", size = 1.25, unit = ` ${tr("so'm")}`, prefix = "" }: {
  value: Amount; className?: string; size?: number; unit?: string; prefix?: string;
}) {
  const text = prefix + formatNumber(value);
  const [int, frac] = text.split(",");
  return (
    <span className="block w-full" style={{ containerType: "inline-size" }}>
      <span
        className={`block font-bold leading-tight ${className}`}
        style={{ fontSize: `clamp(0.8125rem, ${(100 / ((text.length + unit.length) * 0.58)).toFixed(2)}cqw, ${size}rem)` }}
      >
        {int}{frac && <><wbr />,{frac}</>}{unit}
      </span>
    </span>
  );
}

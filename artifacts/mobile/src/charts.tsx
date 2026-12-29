// Grafiklar: saytdagi ranglar va qoidalar. Barmoq bosilgan nuqtaning aniq raqami tepada chiqadi
import { useState } from "react";
import { type GestureResponderEvent, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";

import { compact, formatMoney } from "./money";
import { colors } from "./ui";
import { tr } from "./i18n";

export const CHART = { revenue: "#ff0000", profit: "#2a78d6", neutral: "#7b8494", grid: "#E5E7EB", axis: "#4b5563", series: ["#257de0", "#ff0000", "#00b894", "#f2a600", "#ee7fac"] };
export type Values = (number | null)[];
export type ChartLine = { name: string; values: Values; color: string };
type Format = (n: number) => string;

/** O'q bo'linmalari: 0 doim ko'rinadi, zarar bo'lsa pastga ham davom etadi. */
export function ticks(values: Values): number[] {
  const real = values.filter((v): v is number => v !== null);
  const low = Math.min(0, ...real), high = Math.max(0, ...real);
  if (low === high) return [0, 1];
  const raw = (high - low) / 4, base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * base).find(s => s >= raw * 0.999) ?? raw;
  const out: number[] = [];
  for (let i = Math.floor(low / step + 1e-9); i <= Math.ceil(high / step - 1e-9); i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}

/** Silliq chiziq, lekin haqiqiy qiymatdan oshib ketmaydi (monoton kubik, saytdagi kabi). */
export function smooth(p: { x: number; y: number }[]): string {
  if (!p.length) return "";
  const n = p.length, slope = p.slice(1).map((q, i) => (q.y - p[i].y) / (q.x - p[i].x));
  const m = p.map((_, i) => {
    if (i === 0) return slope[0] ?? 0;
    if (i === n - 1) return slope[n - 2];
    const a = slope[i - 1], b = slope[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${p[0].x},${p[0].y}`;
  for (let i = 1; i < n; i++) {
    const h = (p[i].x - p[i - 1].x) / 3;
    d += `C${p[i - 1].x + h},${p[i - 1].y + m[i - 1] * h} ${p[i].x - h},${p[i].y - m[i] * h} ${p[i].x},${p[i].y}`;
  }
  return d;
}

/** Bo'sh joyda chiziq uziladi: har bo'lak alohida. */
function pieces(values: Values, x: (i: number) => number, y: (v: number) => number) {
  const out: { x: number; y: number }[][] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    if (i === 0 || values[i - 1] === null) out.push([]);
    out[out.length - 1].push({ x: x(i), y: y(v) });
  });
  return out;
}

function Readout({ items, title }: { items: { name: string; color: string; value?: string }[]; title: string }) {
  return (
    <View style={{ gap: 4, marginBottom: 6 }}>
      <Text style={{ fontSize: 13, color: colors.muted }}>{title}</Text>
      {items.map(l => (
        <View key={l.name} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: l.color }} />
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: colors.text }}>{l.name}</Text>
          {l.value ? <Text style={{ marginLeft: "auto", fontSize: 13, fontWeight: "700", color: colors.text }}>{l.value}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const LEFT = 58, RIGHT = 18, BOTTOM = 22, TOP = 8;
type Common = { labels: string[]; pointTitle: (i: number) => string; format?: Format; height?: number; label: string; /** Butun sonlar: o'qda 0.5 chiqmaydi */ whole?: boolean };

/** Katta grafiklar uchun umumiy: o'lchov, o'qlar va barmoq bilan nuqta tanlash. */
function Frame({ labels, pointTitle, height = 220, label, format = formatMoney, whole, series, axisValues, slots, note, children }: Common & {
  series: ChartLine[]; axisValues: Values; slots: boolean; note?: (i: number) => string | null;
  children: (g: { x: (i: number) => number; y: (v: number) => number; slot: number; picked: number | null }) => React.ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const [touched, setPicked] = useState<number | null>(null);
  const n = labels.length, marks = ticks(axisValues).filter(t => !whole || Number.isInteger(t)), low = marks[0], high = marks[marks.length - 1];
  const picked = touched !== null && touched < n ? touched : null; // davr almashsa, eski nuqta qolmasin
  const inner = Math.max(1, width - LEFT - RIGHT), slot = inner / Math.max(1, n);
  const x = (i: number) => LEFT + (slots ? (i + 0.5) * slot : n > 1 ? (i / (n - 1)) * inner : inner / 2);
  const y = (v: number) => TOP + ((high - v) / (high - low)) * (height - TOP - BOTTOM);
  const pick = (e: GestureResponderEvent) => {
    const at = e.nativeEvent.locationX - LEFT;
    const i = slots ? Math.floor(at / slot) : Math.round((at / inner) * (n - 1));
    setPicked(Math.max(0, Math.min(n - 1, i)));
  };
  const longest = Math.max(1, ...labels.map(l => l.length));
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(inner / (longest * 7 + 10)))));
  const value = (s: ChartLine) => { const v = picked === null ? null : s.values[picked]; return v == null ? "—" : format(v); };
  const extra = picked === null ? null : note?.(picked);
  return (
    <View>
      <Readout title={picked === null ? tr("Aniq raqam uchun grafikni bosing") : pointTitle(picked)}
        items={series.map(s => ({ name: s.name, color: s.color, value: picked === null ? undefined : value(s) }))} />
      {extra ? <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 6 }}>{extra}</Text> : null}
      <View style={{ height }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        {width ? (
          <Svg width={width} height={height}>
            {marks.map(t => (
              <G key={t}>
                <Line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#9CA3AF" : CHART.grid} strokeWidth={1} />
                <SvgText x={LEFT - 6} y={y(t) + 4} fontSize={11} fill={CHART.axis} textAnchor="end">{compact(t)}</SvgText>
              </G>
            ))}
            {labels.map((l, i) => (i % every === 0 ? <SvgText key={i} x={x(i)} y={height - 6} fontSize={11} fill={CHART.axis} textAnchor="middle">{l}</SvgText> : null))}
            {picked !== null ? <Line x1={x(picked)} x2={x(picked)} y1={TOP} y2={height - BOTTOM} stroke={CHART.axis} strokeWidth={1} strokeDasharray="3 3" /> : null}
            {children({ x, y, slot, picked })}
          </Svg>
        ) : null}
        <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick} />
      </View>
    </View>
  );
}

export function LineChart({ lines, fill, ...rest }: Common & { lines: ChartLine[]; fill?: boolean }) {
  return (
    <Frame {...rest} series={lines} axisValues={lines.flatMap(l => l.values)} slots={false}>
      {({ x, y, picked }) => lines.map((l, k) => (
        <G key={`${l.name}-${k}`}>
          {pieces(l.values, x, y).map((p, i) => (p.length === 1
            ? <Circle key={i} cx={p[0].x} cy={p[0].y} r={4} fill={l.color} />
            : <G key={i}>
                {fill && k === 0 ? <Path d={`${smooth(p)}L${p[p.length - 1].x},${y(0)}L${p[0].x},${y(0)}Z`} fill={l.color} fillOpacity={0.1} /> : null}
                <Path d={smooth(p)} stroke={l.color} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </G>))}
          {picked !== null && l.values[picked] != null ? <Circle cx={x(picked)} cy={y(l.values[picked] as number)} r={5} fill={l.color} stroke="#fff" strokeWidth={2} /> : null}
        </G>
      ))}
    </Frame>
  );
}

/** Ustunli grafik. `ranges` — prognoz oralig'i (eng kam, eng ko'p). `together` — bir kunda bitta ustun. `stacked` — ustma-ust. */
export function ColumnChart({ series, ranges, together, stacked, ...rest }: Common & { series: ChartLine[]; ranges?: ([number, number] | null)[]; together?: boolean; stacked?: boolean }) {
  const format = rest.format ?? formatMoney, one = together || stacked;
  const under = (k: number, i: number) => (stacked ? series.slice(0, k).reduce((n, s) => n + (s.values[i] ?? 0), 0) : 0);
  return (
    <Frame {...rest} series={series} axisValues={[...(stacked ? rest.labels.map((_, i) => under(series.length, i)) : series.flatMap(s => s.values)), ...(ranges ?? []).flatMap(r => r ?? [])]} slots
      note={i => (ranges?.[i] ? tr("Taxminiy oraliq: {0} – {1}", format(ranges[i][0]), format(ranges[i][1])) : null)}>
      {({ x, y, slot }) => {
        const count = one ? 1 : series.length, w = Math.min(24, (slot * 0.76) / count);
        return (
          <>
            {series.map((s, k) => s.values.map((v, i) => {
              if (!v) return null;
              const left = x(i) - (w * count) / 2 + (one ? 0 : k * w), gap = count > 1 ? 1 : 0, base = under(k, i);
              return <Rect key={`${k}-${i}`} x={left + gap / 2} y={Math.min(y(base + v), y(base))} width={Math.max(1, w - gap)} height={Math.max(1, Math.abs(y(base + v) - y(base)) - (base ? 1 : 0))} rx={stacked ? 1 : Math.min(4, w / 4)} fill={s.color} />;
            }))}
            {(ranges ?? []).map((r, i) => (r ? <Path key={i} d={`M${x(i)},${y(r[0])}V${y(r[1])}M${x(i) - 4},${y(r[0])}h8M${x(i) - 4},${y(r[1])}h8`} stroke={CHART.axis} strokeWidth={1.5} /> : null))}
          </>
        );
      }}
    </Frame>
  );
}

/** Kartadagi kichik chiziq: o'qsiz, faqat yo'nalish. */
export function Spark({ values, color }: { values: Values; color: string }) {
  const [width, setWidth] = useState(0);
  const height = 40, real = values.filter((v): v is number => v !== null);
  const low = Math.min(0, ...real), high = Math.max(0, ...real), n = values.length;
  const x = (i: number) => 4 + (n > 1 ? i / (n - 1) : 0.5) * (width - 8);
  const y = (v: number) => 4 + (high === low ? 1 : (high - v) / (high - low)) * (height - 8);
  return (
    <View style={{ height, marginTop: 6 }} onLayout={e => setWidth(e.nativeEvent.layout.width)} importantForAccessibility="no-hide-descendants">
      {width ? (
        <Svg width={width} height={height}>
          {pieces(values, x, y).map((p, i) => (p.length === 1
            ? <Circle key={i} cx={p[0].x} cy={p[0].y} r={3} fill={color} />
            : <G key={i}><Path d={`${smooth(p)}L${p[p.length - 1].x},${y(0)}L${p[0].x},${y(0)}Z`} fill={color} fillOpacity={0.1} /><Path d={smooth(p)} stroke={color} strokeWidth={2} fill="none" /></G>))}
        </Svg>
      ) : null}
    </View>
  );
}

/** Yotiq ustunlar: har qatorda nom, aniq summa va uning ulushi. Zarar qizil. */
export function Bars({ rows }: { rows: { name: string; value: number; text: string; color: string; note?: string }[] }) {
  const max = Math.max(1, ...rows.map(r => Math.abs(r.value)));
  return (
    <View style={{ gap: 12 }}>
      {rows.map((r, i) => (
        <View key={`${r.name}-${i}`} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
            <Text style={{ flex: 1, color: colors.text }}>{r.name}</Text>
            <Text style={{ fontWeight: "700", color: r.value < 0 ? colors.danger : colors.text }}>{r.text}</Text>
          </View>
          <View style={{ height: 10, borderRadius: 4, backgroundColor: "#EEF0F4", overflow: "hidden" }}>
            <View style={{ height: 10, borderRadius: 4, width: `${(Math.abs(r.value) / max) * 100}%`, backgroundColor: r.value < 0 ? colors.danger : r.color }} />
          </View>
          {r.note ? <Text style={{ fontSize: 12, color: colors.muted }}>{r.note}</Text> : null}
        </View>
      ))}
    </View>
  );
}

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import gsap from "gsap";
import { formatNumber } from "@/lib/money";
import { tr } from "@/lib/i18n";

const KINDS = [
  {
    label: tr("Restoran / Kafe"), title: tr("Restoran va kafe uchun to'liq yechim"),
    points: [tr("Zal xaritasi va stol holati"), tr("Afitsiant va oshpaz paneli"), tr("Retsept bo'yicha masalliqlar ombordan ayiriladi"), tr("Hisobni bo'lib to'lash va stolni ko'chirish"), tr("Telegram bot orqali buyurtma")],
    head: tr("3-stol"), lines: [[tr("Osh"), 2, 45000], [tr("Achichuk"), 1, 15000], [tr("Ko'k choy"), 2, 5000], [tr("Non"), 2, 4000]] as [string, number, number][],
  },
  {
    label: tr("Market / Do'kon"), title: tr("Supermarket va do'kon uchun kassa tizimi"),
    points: [tr("Barcode skanerlash — tezkor sotuv"), tr("Tarozi: kilogrammda aniq hisob"), tr("Partiya kuzatuvi va muddat nazorati"), tr("Ta'minotchilar va buyurtmalar"), tr("Kassa POS — naqd / karta / qarz")],
    head: tr("1-kassa"), lines: [[tr("Coca-Cola 1.5L"), 1, 15000], [tr("Olma, kg"), 2.35, 13000], [tr("Sut 1L"), 2, 14000], [tr("Non"), 3, 4000]] as [string, number, number][],
  },
];

/** Yo'nalish tanlanganda chek qatorma-qator "chop etiladi". */
export function ReceiptSolutions({ onStart }: { onStart: () => void }) {
  const [index, setIndex] = useState(0);
  const paper = useRef<HTMLDivElement>(null);
  const kind = KINDS[index], total = kind.lines.reduce((sum, [, count, price]) => sum + count * price, 0);
  useEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(paper.current!.querySelectorAll("[data-line]"), { opacity: 0, y: -10, duration: 0.25, stagger: 0.12, ease: "steps(3)", scrollTrigger: { trigger: paper.current, start: "top 80%" } });
    });
    return () => media.revert();
  }, [index]);
  return (
    <div className="grid items-center gap-12 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <div role="tablist" aria-label={tr("Yechimlar")} className="mb-8 inline-flex rounded-xl border border-border bg-card p-1">
          {KINDS.map((k, i) => (
            <button key={k.label} role="tab" aria-selected={i === index} onClick={() => setIndex(i)}
              className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors sm:px-6 ${i === index ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{k.label}</button>
          ))}
        </div>
        <h2 className="mb-7 text-3xl font-extrabold leading-tight sm:text-5xl">{kind.title}</h2>
        <ul className="mb-9 space-y-3.5">
          {kind.points.map(p => <li key={p} className="flex items-start gap-3 text-lg"><Check className="mt-1 h-5 w-5 shrink-0 text-primary" strokeWidth={3} />{p}</li>)}
        </ul>
        <button onClick={onStart} className="rounded-xl bg-primary px-7 py-4 font-semibold text-primary-foreground hover:bg-primary/90">{tr("Bepul boshlash")}</button>
      </div>
      <div className="mx-auto w-full max-w-sm rotate-2 drop-shadow-2xl">
        <div ref={paper} key={index} className="landing-receipt px-6 pt-7 text-sm">
          <img data-line src="/logo.png" alt="Resca POS" className="mx-auto mb-3 h-14 w-auto" />
          <p data-line className="text-center">{tr("Namuna chek")} · {kind.head}</p>
          <div data-line className="my-4 border-t border-dashed border-black/40" />
          {kind.lines.map(([name, count, price]) => (
            <div data-line key={name} className="mb-2.5 flex justify-between gap-4">
              <span>{name}<br /><span className="text-black/60">{formatNumber(count)} × {formatNumber(price)}</span></span><span>{formatNumber(count * price)}</span>
            </div>
          ))}
          <div data-line className="my-4 border-t border-dashed border-black/40" />
          <p data-line className="flex justify-between text-lg font-bold"><span>{tr("JAMI")}</span><span>{tr("{0} so'm", formatNumber(total))}</span></p>
          <p data-line className="mt-4 text-center text-black/60">{tr("Xaridingiz uchun rahmat!")}</p>
        </div>
      </div>
    </div>
  );
}

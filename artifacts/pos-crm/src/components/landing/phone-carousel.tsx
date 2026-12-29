import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import login from "@/assets/landing/phone-login.webp";
import orders from "@/assets/landing/phone-orders.webp";
import sell from "@/assets/landing/phone-sell.webp";
import { StoreBadges } from "@/components/landing/store-badges";
import { tr } from "@/lib/i18n";

const SLIDES = [
  { image: orders, width: 378, height: 470, title: tr("Buyurtmalar telefonga keladi"), text: tr("Kuryer yangi buyurtmani, manzilni va mijoz raqamini darrov ko'radi. Qabul qilish ham, topshirish ham bitta tugma.") },
  { image: sell, width: 300, height: 271, title: tr("Zalda turib sotasiz"), text: tr("Afitsiant stol yonida taom tanlaydi, kassir hisobni telefonda yopadi. Bugungi tushum bosh ekranda turadi.") },
  { image: login, width: 377, height: 470, title: tr("Har hodimga o'z ekrani"), text: tr("Kassir, afitsiant, oshpaz, kuryer va ombor mudiri bitta ilovaga kiradi, lekin faqat o'z ishini ko'radi. 4 ta tilda.") },
];

/** Ilova ekranlari: surish, tugma, klaviatura yoki yondagi telefonni bosish bilan almashadi. */
export function PhoneCarousel() {
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const go = (step: number) => setIndex(i => (i + step + SLIDES.length) % SLIDES.length);
  const slide = SLIDES[index];
  return (
    <div role="group" aria-roledescription={tr("Karusel")} aria-label={tr("Mobil ilova ekranlari")} className="grid items-center gap-8 lg:grid-cols-[1.35fr_1fr]"
      onKeyDown={e => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); }}>
      <div className="landing-scene relative h-[400px] cursor-grab touch-pan-y select-none active:cursor-grabbing sm:h-[500px]"
        onPointerDown={e => { start.current = e.clientX; }}
        onPointerUp={e => { const moved = start.current === null ? 0 : e.clientX - start.current; start.current = null; if (Math.abs(moved) > 40) go(moved < 0 ? 1 : -1); }}
        onPointerCancel={() => { start.current = null; }}>
        {SLIDES.map((s, i) => {
          const place = (i - index + SLIDES.length) % SLIDES.length, side = place === 0 ? 0 : place === 1 ? 1 : -1; // o'rtada, o'ngda, chapda
          return (
            <img key={s.title} src={s.image} width={s.width} height={s.height} loading="lazy" draggable={false} alt={side ? "" : s.title} aria-hidden={side !== 0}
              onClick={() => { if (side) go(side); }}
              className="absolute left-1/2 top-1/2 h-auto max-h-full w-[68%] max-w-[390px] object-contain transition-[transform,opacity,filter] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
              style={{ zIndex: side ? 1 : 2, opacity: side ? 0.45 : 1, filter: side ? "saturate(.6)" : "none", transform: `translate(-50%,-50%) translateX(${side * 52}%) translateZ(${side ? -260 : 0}px) rotateY(${side * -32}deg)` }} />
          );
        })}
      </div>
      <div>
        <div aria-live="polite" className="min-h-[11rem]">
          <h3 className="mb-3 text-2xl font-bold sm:text-3xl">{slide.title}</h3>
          <p className="max-w-md leading-relaxed text-muted-foreground">{slide.text}</p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => go(-1)} aria-label={tr("Oldingi")} className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card hover:border-primary"><ChevronLeft className="h-5 w-5" /></button>
          <button onClick={() => go(1)} aria-label={tr("Keyingi")} className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card hover:border-primary"><ChevronRight className="h-5 w-5" /></button>
          <span className="ml-2 text-sm tabular-nums text-muted-foreground">{index + 1} / {SLIDES.length}</span>
        </div>
        <StoreBadges className="mt-10" />
      </div>
    </div>
  );
}

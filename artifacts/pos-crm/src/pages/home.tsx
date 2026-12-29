import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { ArrowRight, Bike, ChefHat, MoveHorizontal, ShoppingBag, Wallet } from "lucide-react";
import dashboardDark from "@/assets/landing/dashboard-dark.webp";
import dashboardLight from "@/assets/landing/dashboard-light.webp";
import phoneRise from "@/assets/landing/phone-rise.webp";
import phoneSpin from "@/assets/landing/phone-spin.webp";
import "@/components/landing/landing.css";
import { PhoneCarousel } from "@/components/landing/phone-carousel";
import { PHONE, PHONE_TEXT, PublicFooter, PublicHeader, useEnter, WRAP } from "@/components/landing/public-shell";
import { ReceiptSolutions } from "@/components/landing/receipt";
import { ScreenCompare } from "@/components/landing/screen-compare";
import { SpriteCanvas, type Sprite, type SpriteHandle } from "@/components/landing/sprite";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { tr } from "@/lib/i18n";

gsap.registerPlugin(ScrollTrigger);

const SPIN: Sprite = { src: phoneSpin, frames: 48, columns: 8, width: 224, height: 456 };
const RISE: Sprite = { src: phoneRise, frames: 28, columns: 14, width: 80, height: 240 };

const STEPS = [
  { icon: ShoppingBag, title: tr("Mijoz buyurtma beradi"), text: tr("Telegram bot, havola yoki stoldagi QR kod orqali. Ilova o'rnatish shart emas."), status: tr("Yangi") },
  { icon: Wallet, title: tr("Kassir qabul qiladi"), text: tr("Buyurtma kassada va telefonda bir vaqtda chiqadi. Mahsulot ombordan shu zahoti ayiriladi."), status: tr("Qabul qilindi") },
  { icon: ChefHat, title: tr("Oshxona tayyorlaydi"), text: tr("Oshpaz o'z ekranida navbatni ko'radi va tayyor bo'lganini belgilaydi."), status: tr("Tayyor") },
  { icon: Bike, title: tr("Kuryer topshiradi"), text: tr("Manzil xaritada, mijoz raqami bir bosishda. Olingan pul darrov tushumga yoziladi."), status: tr("Topshirildi") },
];
const FEATURES = [
  [tr("Sof foyda, taxmin emas"), tr("Har sotuvda tannarx yozib qolinadi. Daromaddan tannarx, xarajat va isrof ayirilib, haqiqiy foyda ko'rinadi.")],
  [tr("Ombor o'zi hisoblanadi"), tr("Har savdodan keyin qoldiq kamayadi, kam qolgan mahsulot haqida xabar keladi.")],
  [tr("Qarz daftari yo'qolmaydi"), tr("Kim qancha qarz olgani va qachon qaytargani mijoz nomida turadi.")],
  [tr("Partiya va muddat"), tr("Yaroqlilik muddati yaqinlashgan mahsulotni oldindan ko'rasiz.")],
  [tr("AI tahlil va prognoz"), tr("Savdo tarixi asosida keyingi kunlar prognozi va nima buyurtma qilish haqida maslahat.")],
  [tr("Har lavozimga o'z ruxsati"), tr("Kassir, afitsiant, oshpaz, kuryer va ombor mudiri faqat o'ziga tegishli bo'limlarni ko'radi.")],
];

// Sahifa shu yerda yangilandimi (F5): unda manzildagi #bo'lim emas, odam turgan joy ochiladi
const loadedAs = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
let reloaded = loadedAs?.type === "reload" && new URL(loadedAs.name).pathname === "/";
const PLACE = "resca_home_scroll";

export default function Home() {
  useThemeColors();
  const { isAuthenticated, enter, setLocation } = useEnter();
  const root = useRef<HTMLDivElement>(null), lenis = useRef<Lenis | null>(null);
  const spin = useRef<SpriteHandle>({ frame: SPIN.frames - 1, draw: () => {} }), rise = useRef<SpriteHandle>({ frame: RISE.frames - 1, draw: () => {} });
  const drag = useRef<{ x: number; frame: number } | null>(null);
  const [step, setStep] = useState(0);

  const toSection = (id: string) => {
    const target = id ? document.getElementById(id) : document.body;
    if (target) lenis.current ? lenis.current.scrollTo(target, { offset: id ? -72 : 0 }) : target.scrollIntoView();
  };
  const start = () => (isAuthenticated ? enter() : setLocation("/contact")); // hisobni jamoa ochib beradi

  useEffect(() => {
    document.title = tr("resca.uz — Restoran, Kafe va Supermarket uchun CRM va POS tizimi");
    const section = reloaded ? "" : location.hash.slice(1);
    window.scrollTo(0, reloaded ? Number(sessionStorage.getItem(PLACE)) : 0);
    reloaded = false;
    if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
    const remember = () => sessionStorage.setItem(PLACE, String(window.scrollY));
    window.addEventListener("pagehide", remember);
    const media = gsap.matchMedia(root);
    // Kompyuterida harakatni kamaytirgan odamga sahifa tinch ko'rinadi
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const smooth = lenis.current = new Lenis();
      smooth.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => smooth.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      spin.current.frame = 0;
      const drawSpin = () => spin.current.draw();
      gsap.timeline({ defaults: { ease: "power3.out" } })
        .from("[data-word]", { yPercent: 110, duration: 0.8, stagger: 0.06 })
        .from("[data-intro]", { opacity: 0, y: 24, duration: 0.7, stagger: 0.1 }, 0.35)
        .from("[data-screen]", { opacity: 0, rotateY: -38, x: 120, duration: 1.3 }, 0.1)
        .from("[data-spin]", { opacity: 0, y: 160, duration: 1.1 }, 0.35)
        .to(spin.current, { frame: SPIN.frames - 1, duration: 1.9, ease: "power2.out", onUpdate: drawSpin }, 0.35);

      const hero = { trigger: "[data-hero]", start: "top top", end: "bottom top", scrub: 0.6 };
      gsap.to("[data-screen-scroll]", { rotateY: 14, rotateX: -6, y: 60, ease: "none", scrollTrigger: hero });
      gsap.to("[data-spin-scroll]", { y: -90, ease: "none", scrollTrigger: hero });
      ScrollTrigger.create({ ...hero, onUpdate: self => { if (self.progress > 0.01) { spin.current.frame = (SPIN.frames - 1) * (1 - self.progress); drawSpin(); } } });

      gsap.from("[data-compare-wrap]", { scale: 0.86, y: 80, ease: "none", scrollTrigger: { trigger: "[data-compare-wrap]", start: "top bottom", end: "top 25%", scrub: 0.6 } });
      gsap.from("[data-line-fill]", { scaleY: 0, ease: "none", scrollTrigger: { trigger: "[data-steps]", start: "top 60%", end: "bottom 60%", scrub: 0.4 } });
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach(el => gsap.from(el, { opacity: 0, y: 44, duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 88%" } }));

      rise.current.frame = 0;
      gsap.to(rise.current, { frame: RISE.frames - 1, duration: 2, ease: "power1.out", onUpdate: () => rise.current.draw(), scrollTrigger: { trigger: "[data-rise]", start: "top 80%" } });
      return () => { gsap.ticker.remove(tick); smooth.destroy(); lenis.current = null; };
    });
    const steps = gsap.utils.toArray<HTMLElement>("[data-step]", root.current).map((el, i) =>
      ScrollTrigger.create({ trigger: el, start: "top 60%", end: "bottom 60%", onToggle: self => { if (self.isActive) setStep(i); } }));
    // Rasmlar va shrift yuklangach o'lchamlar qayta hisoblanadi; boshqa sahifadan /#features bilan kelinsa shu yerga tushadi
    let gone = false;
    const loaded = document.readyState === "complete" ? null : new Promise(done => window.addEventListener("load", done, { once: true }));
    Promise.all([document.fonts.ready, loaded]).then(() => {
      if (gone) return;
      ScrollTrigger.refresh();
      if (section) requestAnimationFrame(() => requestAnimationFrame(() => { if (!gone) toSection(section); })); // GSAP o'lchab bo'lgach
    });
    return () => { gone = true; window.removeEventListener("pagehide", remember); steps.forEach(s => s.kill()); media.revert(); };
  }, []);

  const now = STEPS[step];

  return (
    <div ref={root} className="landing min-h-screen overflow-x-clip bg-background text-foreground">
      <PublicHeader onSection={toSection} />

      <main>
        <section data-hero className="relative">
          <div className={`${WRAP} grid items-center gap-4 pb-20 pt-12 lg:min-h-[calc(100svh-72px)] lg:grid-cols-[1fr_1.15fr] lg:gap-6 lg:py-10`}>
            <div className="relative z-10">
              <h1 className="mb-6 text-[2.6rem] font-extrabold leading-[1.05] sm:text-6xl xl:text-7xl">
                {tr("Savdo, ombor va buyurtmalar bir joyda").split(" ").map((word, i) => <span key={i}><span className="inline-block overflow-hidden pb-[0.12em] align-bottom"><span data-word className="inline-block">{word}</span></span>{" "}</span>)}
              </h1>
              <p data-intro className="mb-9 max-w-xl text-lg leading-relaxed text-muted-foreground sm:text-xl">{tr("Restoran, kafe va do'konlar uchun kassa, ombor, hodimlar va hisobotlar. Kompyuterda ham, telefonda ham.")}</p>
              <div data-intro className="flex flex-col gap-3 sm:flex-row">
                <button onClick={start} className="flex items-center justify-center gap-2 rounded-xl bg-primary px-8 py-4 font-semibold text-primary-foreground hover:bg-primary/90">{tr("Bepul boshlash")}<ArrowRight className="h-5 w-5" /></button>
                <button onClick={() => toSection("screens")} className="rounded-xl border border-border bg-card px-8 py-4 font-semibold hover:border-primary">{tr("Ekranlarni ko'rish")}</button>
              </div>
              <p data-intro className="mt-5 text-sm text-muted-foreground">{tr("10 kun bepul. Karta ma'lumotlari so'ralmaydi.")}</p>
            </div>
            <div className="landing-scene relative h-[380px] sm:h-[520px] lg:h-[600px]">
              <div data-screen-scroll className="absolute left-[12%] top-1/2 w-[135%] -translate-y-1/2 lg:left-[16%] lg:w-[125%]">
                <div data-screen style={{ transform: "rotateY(-16deg) rotateX(5deg)" }}>
                  <img src={dashboardLight} width={1280} height={637} alt={tr("Boshqaruv ekrani: savdo, foyda va qarz")} className="w-full rounded-xl border border-border shadow-2xl dark:hidden" />
                  <img src={dashboardDark} width={1280} height={637} alt={tr("Boshqaruv ekrani: savdo, foyda va qarz")} className="hidden w-full rounded-xl border border-border shadow-2xl dark:block" />
                </div>
              </div>
              <div data-spin-scroll className="absolute bottom-0 left-0 z-10 h-[80%] sm:left-[2%]">
                <div data-spin className="h-full cursor-grab touch-pan-y active:cursor-grabbing"
                  onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); gsap.killTweensOf(spin.current); drag.current = { x: e.clientX, frame: spin.current.frame }; }}
                  onPointerMove={e => { if (!drag.current) return; spin.current.frame = Math.max(0, Math.min(SPIN.frames - 1, drag.current.frame + (e.clientX - drag.current.x) / 5)); spin.current.draw(); }}
                  onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
                  <SpriteCanvas sprite={SPIN} handle={spin} label={tr("Resca POS mobil ilovasi telefonda")} className="h-full w-auto drop-shadow-2xl" />
                </div>
                <p data-intro className="pointer-events-none absolute -bottom-8 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground"><MoveHorizontal className="h-4 w-4" />{tr("Telefonni aylantirib ko'ring")}</p>
              </div>
            </div>
          </div>
        </section>

        <section id="screens" className="py-20 sm:py-28">
          <div className={WRAP}>
            <h2 data-reveal className="mb-10 max-w-3xl text-3xl font-extrabold leading-tight sm:text-5xl">{tr("Kassada tez soting, foydani darrov ko'ring")}</h2>
            <div data-compare-wrap><ScreenCompare /></div>
          </div>
        </section>

        <section id="app" className="border-y border-border/60 bg-card py-20 sm:py-28">
          <div className={WRAP}>
            <h2 data-reveal className="mb-8 max-w-3xl text-3xl font-extrabold leading-tight sm:text-5xl">{tr("Butun jamoa uchun bitta mobil ilova")}</h2>
            <PhoneCarousel />
          </div>
        </section>

        <section className="py-20 sm:py-28">
          <div className={`${WRAP} grid gap-12 lg:grid-cols-2`}>
            <div className="lg:sticky lg:top-32 lg:self-start">
              <h2 data-reveal className="mb-10 text-3xl font-extrabold leading-tight sm:text-5xl">{tr("Buyurtma o'zi yo'lini topadi")}</h2>
              <div className="hidden max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl lg:block">
                <div className="mb-4 flex items-center justify-between gap-3"><span className="text-lg font-bold">№ 6 · {tr("Yetkazib berish")}</span><span className="rounded-full bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground">{now.status}</span></div>
                <div className="flex justify-between border-t border-border pt-4 text-muted-foreground"><span>{tr("Osh")} × 2</span><span>{tr("{0} so'm", "90 000")}</span></div>
                <div className="mt-5 flex gap-2" aria-hidden>{STEPS.map((s, i) => <span key={s.title} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i <= step ? "bg-primary" : "bg-border"}`} />)}</div>
              </div>
            </div>
            <ol data-steps className="relative">
              <span aria-hidden className="absolute bottom-12 left-6 top-6 w-0.5 -translate-x-1/2 bg-border"><span data-line-fill className="block h-full w-full origin-top bg-primary" /></span>
              {STEPS.map(({ icon: Icon, title, text }, i) => (
                <li key={title} data-step className="relative flex gap-6 pb-14 last:pb-0 lg:pb-28 lg:last:pb-12">
                  <span className={`z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-500 ${i <= step ? "border-primary bg-primary text-white" : "border-border bg-background text-muted-foreground"}`}><Icon className="h-5 w-5" /></span>
                  <div className="pt-1.5"><h3 className="mb-2 text-xl font-bold sm:text-2xl">{title}</h3><p className="max-w-md leading-relaxed text-muted-foreground">{text}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="solutions" className="border-y border-border/60 bg-card py-20 sm:py-28"><div className={WRAP}><ReceiptSolutions onStart={start} /></div></section>

        <section id="features" className="py-20 sm:py-28">
          <div className={WRAP}>
            <h2 data-reveal className="mb-12 max-w-3xl text-3xl font-extrabold leading-tight sm:text-5xl">{tr("Kun oxirida raqamlar joyida bo'ladi")}</h2>
            <dl className="border-t border-border">
              {FEATURES.map(([title, text]) => (
                <div key={title} data-reveal className="group grid gap-2 border-b border-border py-7 md:grid-cols-2 md:gap-10">
                  <dt className="text-xl font-bold transition-[color,transform] duration-300 group-hover:translate-x-2 group-hover:text-primary motion-reduce:transform-none sm:text-2xl">{title}</dt>
                  <dd className="max-w-xl leading-relaxed text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="pb-20 sm:pb-28">
          <div className={WRAP}>
            <div className="relative overflow-hidden rounded-3xl bg-[#d90000] px-6 py-14 text-white sm:px-14 sm:py-20">
              <div className="relative z-10 max-w-xl pr-20 sm:pr-0">
                <h2 className="mb-5 text-3xl font-extrabold leading-tight sm:text-5xl">{tr("Hoziroq boshlang")}</h2>
                <p className="mb-9 text-lg">{tr("10 kunlik bepul sinov — karta ma'lumotlari talab qilinmaydi. Restoran yoki do'kon — qaysi yo'nalish bo'lmasin.")}</p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button onClick={start} className="rounded-xl bg-white px-8 py-4 font-bold text-[#c00000] hover:bg-white/90">{tr("Bepul boshlash")}</button>
                  <a href={`tel:${PHONE}`} className="rounded-xl whitespace-nowrap border border-white/70 px-4 py-4 sm:px-8 text-center font-semibold hover:bg-white/10">{PHONE_TEXT}</a>
                </div>
              </div>
              <div data-rise className="absolute bottom-0 right-4 sm:right-16 lg:right-32"><SpriteCanvas sprite={RISE} handle={rise} label={tr("Resca POS mobil ilovasi telefonda")} className="h-auto w-20 sm:w-28" /></div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter onSection={toSection} />
    </div>
  );
}

import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { ThemeToggle } from "@/components/theme-toggle";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.1, duration: 0.5 } }),
};

type Billing = "monthly" | "yearly";

const horecaPlans = [
  {
    name: "Free",
    desc: "10 kunlik bepul sinov",
    monthly: 0,
    yearly: 0,
    trial: 10,
    popular: false,
    features: ["Barcha funksiyalar ochiq", "10 kun bepul sinov", "POS terminal", "Menyu boshqaruvi", "Qarz daftar"],
    limits: "Cheklangan muddat",
  },
  {
    name: "Standart",
    desc: "Kichik va o'rta restoranlar uchun",
    monthly: 299000,
    yearly: 2990000,
    trial: null,
    popular: true,
    features: ["Barcha funksiyalar ochiq", "15 ta hodim", "100 xil mahsulot", "Telegram bot", "Ombor hisobi", "To'liq hisobotlar"],
    limits: "15 hodim · 100 mahsulot",
  },
  {
    name: "Premium",
    desc: "Yirik restoranlar va tarmoqlar uchun",
    monthly: 599000,
    yearly: 5990000,
    trial: null,
    popular: false,
    features: ["Barcha funksiyalar ochiq", "Cheksiz hodimlar", "Cheksiz mahsulotlar", "Telegram bot", "Ombor hisobi", "VIP qo'llab-quvvatlash", "To'liq hisobotlar"],
    limits: "Cheksiz",
  },
];

const retailPlans = [
  {
    name: "Free",
    desc: "10 kunlik bepul sinov",
    monthly: 0,
    yearly: 0,
    trial: 10,
    popular: false,
    features: ["Barcha funksiyalar ochiq", "10 kun bepul sinov", "Barcode skanerlash", "Ombor boshqaruvi", "Kassa POS"],
    limits: "Cheklangan muddat",
  },
  {
    name: "Standart",
    desc: "Kichik va o'rta do'konlar uchun",
    monthly: 299000,
    yearly: 2990000,
    trial: null,
    popular: true,
    features: ["Barcode skanerlash", "15 ta hodim", "500 xil mahsulot", "Ombor boshqaruvi", "Ta'minotchilar", "Narx tarixi", "To'liq hisobotlar"],
    limits: "15 hodim · 500 mahsulot",
  },
  {
    name: "Premium",
    desc: "Yirik supermarketlar uchun",
    monthly: 599000,
    yearly: 5990000,
    trial: null,
    popular: false,
    features: ["Barcha funksiyalar ochiq", "Cheksiz hodimlar", "Cheksiz mahsulotlar", "Ta'minotchilar", "Narx tarixi", "VIP qo'llab-quvvatlash", "To'liq hisobotlar"],
    limits: "Cheksiz",
  },
];

function formatPrice(price: number): string {
  if (price === 0) return "Bepul";
  return price.toLocaleString("uz-UZ").replace(/,/g, " ") + " so'm";
}

function CheckIcon({ color }: { color: string }) {
  return (
    <svg className="w-4 h-4 shrink-0" style={{ color }} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
    </svg>
  );
}

export default function Pricing() {
  useThemeColors();
  useEffect(() => { document.title = "Tariflar — resca.uz"; }, []);
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  const [billing, setBilling] = useState<Billing>("monthly");

  const handleGoToDashboard = () => {
    const role = user?.role;
    if (role === "owner") setLocation("/owner/dashboard");
    else if (role === "shop_admin") setLocation("/retail/dashboard");
    else setLocation("/login");
  };

  const yearlyDiscount = Math.round((1 - 2990000 / (299000 * 12)) * 100);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Navbar */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-zinc-100/90 dark:bg-zinc-900/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <button onClick={() => setLocation("/")} className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
            <img src="/logo.svg" alt="resca.uz" className="w-10 h-10" />
            <span className="font-bold text-xl tracking-tight">resca.uz</span>
          </button>
          <nav className="hidden md:flex items-center gap-1">
            <button onClick={() => setLocation("/")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Bosh sahifa</button>
            <button onClick={() => setLocation("/#solutions")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Yechimlar</button>
            <button onClick={() => setLocation("/#features")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Imkoniyatlar</button>
            <button onClick={() => setLocation("/pricing")} className="px-4 py-2 text-[18px] font-medium text-foreground transition-colors rounded-lg">Tariflar</button>
            <button onClick={() => setLocation("/contact")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Aloqa</button>
          </nav>
          <nav className="flex items-center gap-2">
            <button
              onClick={isAuthenticated ? handleGoToDashboard : () => setLocation("/login")}
              className="px-5 py-2.5 text-[18px] font-semibold bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl transition-all"
            >
              {isAuthenticated ? "Boshqaruv paneli" : "Kirish"}
            </button>
            <ThemeToggle className="text-muted-foreground" />
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative py-16 sm:py-20 overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/3 w-[500px] h-[400px] bg-primary/8 rounded-full blur-3xl" />
          <div className="absolute top-10 right-1/3 w-[400px] h-[300px] bg-primary/5 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <motion.h1
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
            className="text-4xl sm:text-5xl font-bold mb-4"
          >
            Oddiy va <span className="text-primary">shaffof</span> tariflar
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}
            className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8"
          >
            Biznesingiz hajmiga mos tarifni tanlang. Barcha rejalarda 10 kunlik bepul sinov mavjud.
          </motion.p>

          {/* Billing Toggle */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.2 }}
            className="inline-flex items-center p-1 rounded-full bg-card border border-border"
          >
            <button
              onClick={() => setBilling("monthly")}
              className={`relative px-5 py-2 text-sm font-medium rounded-full transition-all ${
                billing === "monthly" ? "text-white" : "text-muted-foreground"
              }`}
            >
              {billing === "monthly" && (
                <motion.div layoutId="billingTab" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", bounce: 0.2, duration: 0.5 }} />
              )}
              <span className="relative z-10">Oylik</span>
            </button>
            <button
              onClick={() => setBilling("yearly")}
              className={`relative px-5 py-2 text-sm font-medium rounded-full transition-all ${
                billing === "yearly" ? "text-white" : "text-muted-foreground"
              }`}
            >
              {billing === "yearly" && (
                <motion.div layoutId="billingTab" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", bounce: 0.2, duration: 0.5 }} />
              )}
              <span className="relative z-10">Yillik</span>
              {billing !== "yearly" && (
                <span className="relative z-10 ml-1.5 text-xs text-primary font-semibold">-{yearlyDiscount}%</span>
              )}
            </button>
          </motion.div>
        </div>
      </section>

      {/* HoReCa Plans */}
      <section className="pb-16 sm:pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="flex items-center gap-3 mb-8">
            <span className="text-2xl">🍽️</span>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold">Restoran & Kafe tariflari</h2>
              <p className="text-sm text-muted-foreground">HoReCa yo'nalishi uchun</p>
            </div>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-6">
            {horecaPlans.map((plan, i) => (
              <motion.div
                key={plan.name}
                initial="hidden" whileInView="visible" viewport={{ once: true }} custom={i + 1} variants={fadeUp}
                className={`relative rounded-2xl p-7 transition-all duration-300 hover:-translate-y-1 ${
                  plan.popular
                    ? "bg-gradient-to-b from-primary/10 to-card border-2 border-primary/40 shadow-xl shadow-primary/10"
                    : "bg-card border border-border hover:border-primary/30 hover:shadow-lg"
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="px-4 py-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold shadow-lg">Mashhur</span>
                  </div>
                )}
                <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                <p className="text-sm text-muted-foreground mb-4">{plan.desc}</p>
                <div className="mb-5">
                  <span className="text-3xl font-bold">{formatPrice(billing === "yearly" ? plan.yearly : plan.monthly)}</span>
                  {plan.monthly > 0 && <span className="text-sm text-muted-foreground ml-1">/ {billing === "yearly" ? "yil" : "oy"}</span>}
                  {plan.trial && <div className="text-xs text-primary font-medium mt-1">{plan.trial} kun bepul sinov</div>}
                </div>
                <div className="text-xs text-muted-foreground mb-4 px-3 py-1.5 rounded-lg bg-muted/50 inline-block">{plan.limits}</div>
                <ul className="space-y-2.5 mb-6">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm">
                      <CheckIcon color="hsl(var(--primary-text))" />
                      <span className="text-muted-foreground">{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setLocation("/login")}
                  className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    plan.popular
                      ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-md"
                      : "bg-muted hover:bg-muted/80 text-foreground"
                  }`}
                >
                  {plan.trial ? "Bepul boshlash" : "Tanlash"}
                </button>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Retail Plans */}
      <section className="pb-20 sm:pb-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="flex items-center gap-3 mb-8">
            <span className="text-2xl">🛒</span>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold">Supermarket & Do'kon tariflari</h2>
              <p className="text-sm text-muted-foreground">Retail yo'nalishi uchun</p>
            </div>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-6">
            {retailPlans.map((plan, i) => (
              <motion.div
                key={plan.name}
                initial="hidden" whileInView="visible" viewport={{ once: true }} custom={i + 1} variants={fadeUp}
                className={`relative rounded-2xl p-7 transition-all duration-300 hover:-translate-y-1 ${
                  plan.popular
                    ? "bg-gradient-to-b from-primary/10 to-card border-2 border-primary/40 shadow-xl shadow-primary/10"
                    : "bg-card border border-border hover:border-primary/30 hover:shadow-lg"
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="px-4 py-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold shadow-lg">Mashhur</span>
                  </div>
                )}
                <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                <p className="text-sm text-muted-foreground mb-4">{plan.desc}</p>
                <div className="mb-5">
                  <span className="text-3xl font-bold">{formatPrice(billing === "yearly" ? plan.yearly : plan.monthly)}</span>
                  {plan.monthly > 0 && <span className="text-sm text-muted-foreground ml-1">/ {billing === "yearly" ? "yil" : "oy"}</span>}
                  {plan.trial && <div className="text-xs text-primary font-medium mt-1">{plan.trial} kun bepul sinov</div>}
                </div>
                <div className="text-xs text-muted-foreground mb-4 px-3 py-1.5 rounded-lg bg-muted/50 inline-block">{plan.limits}</div>
                <ul className="space-y-2.5 mb-6">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm">
                      <CheckIcon color="hsl(var(--primary-text))" />
                      <span className="text-muted-foreground">{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setLocation("/login")}
                  className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    plan.popular
                      ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-md"
                      : "bg-muted hover:bg-muted/80 text-foreground"
                  }`}
                >
                  {plan.trial ? "Bepul boshlash" : "Tanlash"}
                </button>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-16 sm:py-20 border-t border-border/50 bg-card/30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <motion.h2 initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-2xl sm:text-3xl font-bold text-center mb-10">
            Ko'p so'raladigan savollar
          </motion.h2>
          {[
            { q: "Bepul sinov muddatida to'lov talab qilinadimi?", a: "Yo'q. 10 kunlik bepul sinov davomida hech qanday to'lov olinmaydi. Sinov muddati tugagach, o'zingizga mos tarifni tanlaysiz." },
            { q: "Tarifni keyinroq o'zgartirish mumkinmi?", a: "Ha. Istalgan vaqtda tarifingizni oshirish yoki pasaytirish mumkin. O'zgarish keyingi to'lov davridan boshlab amal qiladi." },
            { q: "Yillik to'lovda qanday chegirma bor?", a: `Yillik to'lov tanlasangiz, ${yearlyDiscount}% gacha tejaysiz. Oylik narxga nisbatan 2 oy bepul chiqadi.` },
            { q: "Ikkala yo'nalishni bir vaqtda ishlatish mumkinmi?", a: "Ha. Bitta hisobda restoran va do'kon korxonalarini yaratishingiz mumkin. Har biri uchun alohida tarif tanlanadi." },
          ].map((item, i) => (
            <motion.div key={i} initial="hidden" whileInView="visible" viewport={{ once: true }} custom={i + 1} variants={fadeUp} className="mb-5 p-5 rounded-2xl bg-card border border-border">
              <h3 className="font-semibold text-sm mb-2">{item.q}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{item.a}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/50 bg-zinc-50 dark:bg-zinc-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-2.5 mb-4">
                <img src="/logo.svg" alt="resca.uz" className="w-11 h-11" />
                <span className="font-bold text-xl text-foreground">resca.uz</span>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed mb-5 max-w-sm">
                Restoran, kafe va supermarket biznesini raqamlashtirish uchun zamonaviy CRM va POS tizimi. O'zbekiston bo'ylab 24/7 xizmat.
              </p>
              <div className="flex items-center gap-3">
                <a href="https://t.me/webtexnogroup" target="_blank" rel="noopener noreferrer" className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center hover:bg-blue-500/20 transition-colors">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 1 0 24 12 12.017 12.017 0 0 0 11.944 0Zm4.96 8.284-2.085 9.818c-.157.709-.57.88-1.154.548l-3.18-2.34-1.534 1.476c-.169.17-.312.311-.64.311l.228-3.221 5.879-5.313c.256-.228-.055-.354-.397-.126L8.29 14.5l-3.099-.97c-.674-.21-.686-.674.14-.998l12.09-4.665c.562-.204 1.054.138.483 1.417Z" /></svg>
                </a>
                <a href="tel:+998999649695" className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center hover:bg-primary/20 transition-colors">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                </a>
                <a href="mailto:webtexnogroup@gmail.com" className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center hover:bg-purple-500/20 transition-colors">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                </a>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" /> Restoran & Kafe
              </h4>
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                {["POS Terminal", "Menyu boshqaruvi", "Zal va stollar", "Qarz daftar", "Hisobotlar"].map((item) => (
                  <li key={item} className="hover:text-foreground transition-colors cursor-default">{item}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" /> Supermarket
              </h4>
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                {["Barcode skanerlash", "Ombor boshqaruvi", "Ta'minotchilar", "Narx tarixi", "Kassa POS"].map((item) => (
                  <li key={item} className="hover:text-foreground transition-colors cursor-default">{item}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-4">Sahifalar</h4>
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                <li><button onClick={() => setLocation("/")} className="hover:text-foreground transition-colors">Bosh sahifa</button></li>
                <li><button onClick={() => setLocation("/pricing")} className="hover:text-foreground transition-colors">Tariflar</button></li>
                <li><button onClick={() => setLocation("/contact")} className="hover:text-foreground transition-colors">Aloqa</button></li>
                <li><button onClick={() => setLocation("/login")} className="hover:text-foreground transition-colors">Tizimga kirish</button></li>
              </ul>
            </div>
          </div>
        </div>

        <div className="border-t border-border/50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>&copy; 2026 resca.uz. Barcha huquqlar himoyalangan.</span>
            <div className="flex items-center gap-4">
              <span>O'zbek tilida</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span className="text-primary font-medium">Restoran</span>
              <span>+</span>
              <span className="text-primary font-medium">Do'kon</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span>v3.0</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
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
            <img src="/favicon.png" alt="resca.uz" className="w-10 h-10 rounded-lg object-cover" />
            <span className="font-bold text-xl tracking-tight">resca.uz</span>
          </button>
          <nav className="hidden md:flex items-center gap-1">
            <button onClick={() => setLocation("/")} className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Bosh sahifa</button>
            <button onClick={() => setLocation("/#features")} className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Imkoniyatlar</button>
            <button onClick={() => setLocation("/#solutions")} className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Yechimlar</button>
            <button onClick={() => setLocation("/pricing")} className="px-4 py-2 text-[15px] font-medium text-foreground transition-colors rounded-lg">Tariflar</button>
            <button onClick={() => setLocation("/contact")} className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Aloqa</button>
          </nav>
          <nav className="flex items-center gap-2">
            <button
              onClick={isAuthenticated ? handleGoToDashboard : () => setLocation("/login")}
              className="px-5 py-2.5 text-[15px] font-semibold bg-[#E0714F] hover:bg-[#D06040] text-white rounded-xl transition-all"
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
          <div className="absolute top-0 left-1/3 w-[500px] h-[400px] bg-[#E0714F]/8 rounded-full blur-3xl" />
          <div className="absolute top-10 right-1/3 w-[400px] h-[300px] bg-emerald-500/8 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <motion.h1
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
            className="text-4xl sm:text-5xl font-bold mb-4"
          >
            Oddiy va <span className="bg-gradient-to-r from-[#E0714F] to-emerald-500 bg-clip-text text-transparent">shaffof</span> tariflar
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
                <motion.div layoutId="billingTab" className="absolute inset-0 rounded-full bg-[#E0714F]" transition={{ type: "spring", bounce: 0.2, duration: 0.5 }} />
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
                <motion.div layoutId="billingTab" className="absolute inset-0 rounded-full bg-emerald-500" transition={{ type: "spring", bounce: 0.2, duration: 0.5 }} />
              )}
              <span className="relative z-10">Yillik</span>
              {billing !== "yearly" && (
                <span className="relative z-10 ml-1.5 text-xs text-emerald-500 font-semibold">-{yearlyDiscount}%</span>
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
                    ? "bg-gradient-to-b from-[#E0714F]/10 to-card border-2 border-[#E0714F]/40 shadow-xl shadow-[#E0714F]/10"
                    : "bg-card border border-border hover:border-[#E0714F]/30 hover:shadow-lg"
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="px-4 py-1 rounded-full bg-[#E0714F] text-white text-xs font-semibold shadow-lg">Mashhur</span>
                  </div>
                )}
                <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                <p className="text-sm text-muted-foreground mb-4">{plan.desc}</p>
                <div className="mb-5">
                  <span className="text-3xl font-bold">{formatPrice(billing === "yearly" ? plan.yearly : plan.monthly)}</span>
                  {plan.monthly > 0 && <span className="text-sm text-muted-foreground ml-1">/ {billing === "yearly" ? "yil" : "oy"}</span>}
                  {plan.trial && <div className="text-xs text-emerald-500 font-medium mt-1">{plan.trial} kun bepul sinov</div>}
                </div>
                <div className="text-xs text-muted-foreground mb-4 px-3 py-1.5 rounded-lg bg-muted/50 inline-block">{plan.limits}</div>
                <ul className="space-y-2.5 mb-6">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm">
                      <CheckIcon color="#E0714F" />
                      <span className="text-muted-foreground">{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setLocation("/login")}
                  className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    plan.popular
                      ? "bg-[#E0714F] hover:bg-[#D06040] text-white shadow-md"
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
                    ? "bg-gradient-to-b from-emerald-500/10 to-card border-2 border-emerald-500/40 shadow-xl shadow-emerald-500/10"
                    : "bg-card border border-border hover:border-emerald-500/30 hover:shadow-lg"
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="px-4 py-1 rounded-full bg-emerald-500 text-white text-xs font-semibold shadow-lg">Mashhur</span>
                  </div>
                )}
                <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                <p className="text-sm text-muted-foreground mb-4">{plan.desc}</p>
                <div className="mb-5">
                  <span className="text-3xl font-bold">{formatPrice(billing === "yearly" ? plan.yearly : plan.monthly)}</span>
                  {plan.monthly > 0 && <span className="text-sm text-muted-foreground ml-1">/ {billing === "yearly" ? "yil" : "oy"}</span>}
                  {plan.trial && <div className="text-xs text-emerald-500 font-medium mt-1">{plan.trial} kun bepul sinov</div>}
                </div>
                <div className="text-xs text-muted-foreground mb-4 px-3 py-1.5 rounded-lg bg-muted/50 inline-block">{plan.limits}</div>
                <ul className="space-y-2.5 mb-6">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm">
                      <CheckIcon color="#10b981" />
                      <span className="text-muted-foreground">{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setLocation("/login")}
                  className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    plan.popular
                      ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-md"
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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.png" alt="resca.uz" className="w-9 h-9 rounded-lg object-cover" />
            <span className="font-bold text-foreground">resca.uz</span>
          </div>
          <div className="flex items-center gap-6 text-sm text-muted-foreground">
            <button onClick={() => setLocation("/")} className="hover:text-foreground transition-colors">Bosh sahifa</button>
            <button onClick={() => setLocation("/pricing")} className="hover:text-foreground transition-colors">Tariflar</button>
            <button onClick={() => setLocation("/contact")} className="hover:text-foreground transition-colors">Aloqa</button>
          </div>
          <span className="text-xs text-muted-foreground">&copy; 2026 resca.uz</span>
        </div>
      </footer>
    </div>
  );
}

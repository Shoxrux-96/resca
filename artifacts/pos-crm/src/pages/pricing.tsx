import { useLocation } from "wouter";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { PublicFooter, PublicHeader } from "@/components/landing/public-shell";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { tr } from "@/lib/i18n";

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.1, duration: 0.5 } }),
};

type Billing = "monthly" | "yearly";

const horecaPlans = [
  {
    name: tr("Free"),
    desc: tr("10 kunlik bepul sinov"),
    monthly: 0,
    yearly: 0,
    trial: 10,
    popular: false,
    features: [tr("Barcha funksiyalar ochiq"), tr("10 kun bepul sinov"), tr("POS terminal"), tr("Menyu boshqaruvi"), tr("Qarz daftar")],
    limits: tr("Cheklangan muddat"),
  },
  {
    name: tr("Standart"),
    desc: tr("Kichik va o'rta restoranlar uchun"),
    monthly: 151000,
    yearly: 1510000,
    trial: null,
    popular: true,
    features: [tr("Barcha funksiyalar ochiq"), tr("10 ta hodim"), tr("300 xil mahsulot"), tr("Telegram bot"), tr("Ombor hisobi"), tr("To'liq hisobotlar")],
    limits: tr("10 hodim · 300 mahsulot"),
  },
  {
    name: tr("Premium"),
    desc: tr("Yirik restoranlar va tarmoqlar uchun"),
    monthly: 303000,
    yearly: 3030000,
    trial: null,
    popular: false,
    features: [tr("Barcha funksiyalar ochiq"), tr("Cheksiz hodimlar"), tr("Cheksiz mahsulotlar"), tr("Telegram bot"), tr("Ombor hisobi"), tr("VIP qo'llab-quvvatlash"), tr("To'liq hisobotlar")],
    limits: tr("Cheksiz"),
  },
];

const retailPlans = [
  {
    name: tr("Free"),
    desc: tr("10 kunlik bepul sinov"),
    monthly: 0,
    yearly: 0,
    trial: 10,
    popular: false,
    features: [tr("Barcha funksiyalar ochiq"), tr("10 kun bepul sinov"), tr("Barcode skanerlash"), tr("Ombor boshqaruvi"), tr("Kassa POS")],
    limits: tr("Cheklangan muddat"),
  },
  {
    name: tr("Standart"),
    desc: tr("Kichik va o'rta do'konlar uchun"),
    monthly: 151000,
    yearly: 1510000,
    trial: null,
    popular: true,
    features: [tr("Barcode skanerlash"), tr("5 ta hodim"), tr("300 xil mahsulot"), tr("Ombor boshqaruvi"), tr("Ta'minotchilar"), tr("Narx tarixi"), tr("To'liq hisobotlar")],
    limits: tr("5 hodim · 300 mahsulot"),
  },
  {
    name: tr("Premium"),
    desc: tr("Yirik supermarketlar uchun"),
    monthly: 303000,
    yearly: 3030000,
    trial: null,
    popular: false,
    features: [tr("Barcha funksiyalar ochiq"), tr("Cheksiz hodimlar"), tr("Cheksiz mahsulotlar"), tr("Ta'minotchilar"), tr("Narx tarixi"), tr("VIP qo'llab-quvvatlash"), tr("To'liq hisobotlar")],
    limits: tr("Cheksiz"),
  },
];

function formatPrice(price: number): string {
  if (price === 0) return tr("Bepul");
  return price.toLocaleString("uz-UZ").replace(/,/g, " ") + ` ${tr("so'm")}`;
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
  useEffect(() => { document.title = tr("Tariflar — resca.uz"); }, []);
  const [, setLocation] = useLocation();
  const [billing, setBilling] = useState<Billing>("monthly");

  const yearlyDiscount = Math.round((1 - 1510000 / (151000 * 12)) * 100);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicHeader />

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
            {tr("Oddiy va")}{" "}<span className="text-primary">{tr("shaffof")}</span>{" "}{tr("tariflar")}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}
            className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8"
          >
            {tr("Biznesingiz hajmiga mos tarifni tanlang. Barcha rejalarda 10 kunlik bepul sinov mavjud.")}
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
              <span className="relative z-10">{tr("Oylik")}</span>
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
              <span className="relative z-10">{tr("Yillik")}</span>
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
              <h2 className="text-xl sm:text-2xl font-bold">{tr("Restoran & Kafe tariflari")}</h2>
              <p className="text-sm text-muted-foreground">{tr("HoReCa yo'nalishi uchun")}</p>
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
                    <span className="px-4 py-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold shadow-lg">{tr("Mashhur")}</span>
                  </div>
                )}
                <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                <p className="text-sm text-muted-foreground mb-4">{plan.desc}</p>
                <div className="mb-5">
                  <span className="text-3xl font-bold">{formatPrice(billing === "yearly" ? plan.yearly : plan.monthly)}</span>
                  {plan.monthly > 0 && <span className="text-sm text-muted-foreground ml-1">/ {billing === "yearly" ? tr("yil") : tr("oy")}</span>}
                  {plan.trial && <div className="text-xs text-primary font-medium mt-1">{tr("{0} kun bepul sinov", plan.trial)}</div>}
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
                  {plan.trial ? tr("Bepul boshlash") : tr("Tanlash")}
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
              <h2 className="text-xl sm:text-2xl font-bold">{tr("Supermarket & Do'kon tariflari")}</h2>
              <p className="text-sm text-muted-foreground">{tr("Retail yo'nalishi uchun")}</p>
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
                    <span className="px-4 py-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold shadow-lg">{tr("Mashhur")}</span>
                  </div>
                )}
                <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                <p className="text-sm text-muted-foreground mb-4">{plan.desc}</p>
                <div className="mb-5">
                  <span className="text-3xl font-bold">{formatPrice(billing === "yearly" ? plan.yearly : plan.monthly)}</span>
                  {plan.monthly > 0 && <span className="text-sm text-muted-foreground ml-1">/ {billing === "yearly" ? tr("yil") : tr("oy")}</span>}
                  {plan.trial && <div className="text-xs text-primary font-medium mt-1">{tr("{0} kun bepul sinov", plan.trial)}</div>}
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
                  {plan.trial ? tr("Bepul boshlash") : tr("Tanlash")}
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
            {tr("Ko'p so'raladigan savollar")}
          </motion.h2>
          {[
            { q: tr("Bepul sinov muddatida to'lov talab qilinadimi?"), a: tr("Yo'q. 10 kunlik bepul sinov davomida hech qanday to'lov olinmaydi. Sinov muddati tugagach, o'zingizga mos tarifni tanlaysiz.") },
            { q: tr("Tarifni keyinroq o'zgartirish mumkinmi?"), a: tr("Ha. Istalgan vaqtda tarifingizni oshirish yoki pasaytirish mumkin. O'zgarish keyingi to'lov davridan boshlab amal qiladi.") },
            { q: tr("Yillik to'lovda qanday chegirma bor?"), a: tr("Yillik to'lov tanlasangiz, {0}% gacha tejaysiz. Oylik narxga nisbatan 2 oy bepul chiqadi.", yearlyDiscount) },
            { q: tr("Ikkala yo'nalishni bir vaqtda ishlatish mumkinmi?"), a: tr("Ha. Bitta hisobda restoran va do'kon korxonalarini yaratishingiz mumkin. Har biri uchun alohida tarif tanlanadi.") },
          ].map((item, i) => (
            <motion.div key={i} initial="hidden" whileInView="visible" viewport={{ once: true }} custom={i + 1} variants={fadeUp} className="mb-5 p-5 rounded-2xl bg-card border border-border">
              <h3 className="font-semibold text-sm mb-2">{item.q}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{item.a}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <PublicFooter />
    </div>
  );
}

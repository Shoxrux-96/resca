import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { useEffect } from "react";
import { motion } from "framer-motion";

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.1, duration: 0.5 } }),
};

export default function Contact() {
  useEffect(() => { document.title = "Aloqa — resca.uz"; }, []);
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();

  const handleGoToDashboard = () => {
    const role = user?.role;
    if (role === "owner") setLocation("/owner/dashboard");
    else if (role === "shop_admin") setLocation("/retail/dashboard");
    else setLocation("/login");
  };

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
            <button onClick={() => setLocation("/pricing")} className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Tariflar</button>
            <button onClick={() => setLocation("/contact")} className="px-4 py-2 text-[15px] font-medium text-foreground transition-colors rounded-lg">Aloqa</button>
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
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-purple-500/8 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <motion.h1
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
            className="text-4xl sm:text-5xl font-bold mb-4"
          >
            Biz bilan <span className="bg-gradient-to-r from-[#E0714F] to-purple-500 bg-clip-text text-transparent">bog'laning</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}
            className="text-lg text-muted-foreground max-w-2xl mx-auto"
          >
            Savollaringiz bormi? Biz har doim yordam berishga tayyormiz.
          </motion.p>
        </div>
      </section>

      {/* Contact Cards */}
      <section className="pb-20 sm:pb-28">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="grid md:grid-cols-3 gap-6 mb-14">
            {/* Phone */}
            <motion.a
              href="tel:+998999649695"
              initial="hidden" whileInView="visible" viewport={{ once: true }} custom={1} variants={fadeUp}
              className="group relative p-7 rounded-2xl bg-card border border-border hover:border-[#E0714F]/40 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-[#E0714F]/10 text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
              </div>
              <h3 className="font-bold text-base mb-1">Telefon</h3>
              <p className="text-[#E0714F] font-semibold text-lg">+998 99 964 96 95</p>
              <p className="text-xs text-muted-foreground mt-2">Dush — Shan: 09:00 — 18:00</p>
            </motion.a>

            {/* Email */}
            <motion.a
              href="mailto:webtexnogroup@gmail.com"
              initial="hidden" whileInView="visible" viewport={{ once: true }} custom={2} variants={fadeUp}
              className="group relative p-7 rounded-2xl bg-card border border-border hover:border-purple-500/40 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-purple-500/10 text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-purple-500/10 text-purple-500 flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="font-bold text-base mb-1">Email</h3>
              <p className="text-purple-500 font-semibold">webtexnogroup@gmail.com</p>
              <p className="text-xs text-muted-foreground mt-2">24 soat ichida javob beramiz</p>
            </motion.a>

            {/* Telegram */}
            <motion.a
              href="https://t.me/webtexnogroup"
              target="_blank"
              rel="noopener noreferrer"
              initial="hidden" whileInView="visible" viewport={{ once: true }} custom={3} variants={fadeUp}
              className="group relative p-7 rounded-2xl bg-card border border-border hover:border-blue-500/40 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-blue-500/10 text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-blue-500/10 text-blue-500 flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                <svg className="w-7 h-7" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M11.944 0A12 12 0 1 0 24 12 12.017 12.017 0 0 0 11.944 0Zm4.96 8.284-2.085 9.818c-.157.709-.57.88-1.154.548l-3.18-2.34-1.534 1.476c-.169.17-.312.311-.64.311l.228-3.221 5.879-5.313c.256-.228-.055-.354-.397-.126L8.29 14.5l-3.099-.97c-.674-.21-.686-.674.14-.998l12.09-4.665c.562-.204 1.054.138.483 1.417Z" />
                </svg>
              </div>
              <h3 className="font-bold text-base mb-1">Telegram</h3>
              <p className="text-blue-500 font-semibold">@webtexnogroup</p>
              <p className="text-xs text-muted-foreground mt-2">Tezkor aloqa uchun</p>
            </motion.a>
          </div>

          {/* Company Info */}
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}
            className="rounded-3xl bg-gradient-to-br from-card via-card to-[#E0714F]/5 border border-border p-8 sm:p-12"
          >
            <div className="grid md:grid-cols-2 gap-10">
              <div>
                <h2 className="text-2xl font-bold mb-4">WebTexno Group</h2>
                <p className="text-muted-foreground leading-relaxed mb-6">
                  Biz zamonaviy veb-texnologiyalar asosida biznes yechimlari yaratamiz.
                  resca.uz — bizning asosiy mahsulotimiz bo'lib, restoran va do'kon egalari uchun
                  POS va CRM tizimini taqdim etadi.
                </p>
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center shrink-0 mt-0.5">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-medium">Manzil</p>
                      <p className="text-sm text-muted-foreground">O'zbekiston, Toshkent shahri</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0 mt-0.5">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-medium">Ish vaqti</p>
                      <p className="text-sm text-muted-foreground">Dushanba — Shanba: 09:00 — 18:00</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Links */}
              <div className="bg-card/50 rounded-2xl border border-border p-6">
                <h3 className="font-bold text-base mb-5">Tezkor havolalar</h3>
                <div className="space-y-3">
                  {[
                    { label: "Bosh sahifa", href: "/", icon: "🏠" },
                    { label: "Tariflar va narxlar", href: "/pricing", icon: "💰" },
                    { label: "Tizimga kirish", href: "/login", icon: "🔐" },
                  ].map((link) => (
                    <button
                      key={link.href}
                      onClick={() => setLocation(link.href)}
                      className="w-full flex items-center gap-3 p-3 rounded-xl bg-muted/30 hover:bg-muted/60 transition-all text-left group"
                    >
                      <span className="text-lg">{link.icon}</span>
                      <span className="text-sm font-medium group-hover:text-foreground text-muted-foreground transition-colors">{link.label}</span>
                      <svg className="w-4 h-4 text-muted-foreground/50 ml-auto group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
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

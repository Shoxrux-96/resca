import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { ThemeToggle } from "@/components/theme-toggle";
import { useEffect } from "react";
import { motion } from "framer-motion";

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.1, duration: 0.5 } }),
};

export default function Contact() {
  useThemeColors();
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
            <img src="/logo.svg" alt="resca.uz" className="w-10 h-10" />
            <span className="font-bold text-xl tracking-tight">resca.uz</span>
          </button>
          <nav className="hidden md:flex items-center gap-1">
            <button onClick={() => setLocation("/")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Bosh sahifa</button>
            <button onClick={() => setLocation("/#solutions")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Yechimlar</button>
            <button onClick={() => setLocation("/#features")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Imkoniyatlar</button>
            <button onClick={() => setLocation("/pricing")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Tariflar</button>
            <button onClick={() => setLocation("/contact")} className="px-4 py-2 text-[18px] font-medium text-foreground transition-colors rounded-lg">Aloqa</button>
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

      {/* Contact — Single Card */}
      <section className="py-16 sm:py-24">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
            className="rounded-3xl bg-card border border-border shadow-xl overflow-hidden"
          >
            {/* Card Header */}
            <div className="bg-primary px-8 sm:px-12 py-10 text-center text-primary-foreground">
              <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center mx-auto mb-5">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold mb-2">Biz bilan bog'laning</h1>
              <p className="text-white text-base">Savollaringiz bormi? Biz har doim yordam berishga tayyormiz.</p>
            </div>

            {/* Card Body */}
            <div className="px-8 sm:px-12 py-10 space-y-8">
              {/* Contact Methods */}
              <div className="grid sm:grid-cols-3 gap-5">
                <a
                  href="tel:+998999649695"
                  className="group flex flex-col items-center gap-3 p-5 rounded-2xl bg-primary/5 hover:bg-primary/10 border border-primary/10 hover:border-primary/30 transition-all duration-300"
                >
                  <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </div>
                  <div className="text-center">
                    <div className="text-xs text-muted-foreground mb-1">Telefon</div>
                    <div className="text-primary font-bold text-sm">+998 99 964 96 95</div>
                  </div>
                </a>

                <a
                  href="mailto:webtexnogroup@gmail.com"
                  className="group flex flex-col items-center gap-3 p-5 rounded-2xl bg-primary/5 hover:bg-primary/10 border border-primary/10 hover:border-primary/30 transition-all duration-300"
                >
                  <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div className="text-center">
                    <div className="text-xs text-muted-foreground mb-1">Email</div>
                    <div className="text-primary font-bold text-sm">webtexnogroup@gmail.com</div>
                  </div>
                </a>

                <a
                  href="https://t.me/webtexnogroup"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col items-center gap-3 p-5 rounded-2xl bg-primary/5 hover:bg-primary/10 border border-primary/10 hover:border-primary/30 transition-all duration-300"
                >
                  <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M11.944 0A12 12 0 1 0 24 12 12.017 12.017 0 0 0 11.944 0Zm4.96 8.284-2.085 9.818c-.157.709-.57.88-1.154.548l-3.18-2.34-1.534 1.476c-.169.17-.312.311-.64.311l.228-3.221 5.879-5.313c.256-.228-.055-.354-.397-.126L8.29 14.5l-3.099-.97c-.674-.21-.686-.674.14-.998l12.09-4.665c.562-.204 1.054.138.483 1.417Z" />
                    </svg>
                  </div>
                  <div className="text-center">
                    <div className="text-xs text-muted-foreground mb-1">Telegram</div>
                    <div className="text-blue-500 font-bold text-sm">@webtexnogroup</div>
                  </div>
                </a>
              </div>

              {/* Divider */}
              <div className="border-t border-border" />

              {/* Company Info */}
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <img src="/logo.svg" alt="resca.uz" className="w-10 h-10" />
                  <div>
                    <h2 className="font-bold text-lg">WebTexno Group</h2>
                    <p className="text-xs text-muted-foreground">resca.uz — POS & CRM tizimi</p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed mb-6">
                  Biz zamonaviy veb-texnologiyalar asosida biznes yechimlari yaratamiz.
                  Restoran va do'kon egalari uchun POS va CRM tizimini taqdim etamiz.
                </p>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="flex items-center gap-3 p-4 rounded-xl bg-muted/40">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Manzil</p>
                      <p className="text-sm font-medium">Toshkent, O'zbekiston</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-4 rounded-xl bg-muted/40">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Ish vaqti</p>
                      <p className="text-sm font-medium">Dush — Shan: 09:00 — 18:00</p>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </motion.div>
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

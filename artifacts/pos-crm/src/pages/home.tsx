import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className || "w-4 h-4"} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
    </svg>
  );
}

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.1, duration: 0.5, ease: "easeOut" } }),
};

const allFeatures = [
  { icon: "📊", title: "Real vaqtda tahlillar", desc: "Savdo dinamikasi va foyda haqida soniyali hisobotlar oling.", color: "#fa6705" },
  { icon: "☁️", title: "Bulutli kassa", desc: "Savdo va to'lov ma'lumotlarini serverda saqlang. Ishlash uchun internet aloqasi kerak.", color: "#e05a00" },
  { icon: "📱", title: "Mobil boshqaruv", desc: "Istalgan joydan turib do'koningizni telefon orqali boshqaring.", color: "#fa6705" },
  { icon: "📦", title: "Ombor va inventarizatsiya", desc: "Mahsulotlar qoldiqini avtomatik nazorat qiling va kamayganda xabar oling.", color: "#ff8c33" },
  { icon: "👥", title: "Mijozlar sadoqati", desc: "Keshbeklar, promokodlar va sovg'a voucherlari bilan mijozlarni ushlab qoling.", color: "#c85200" },
  { icon: "👤", title: "Xodimlar va rollar", desc: "Kassir, menejer kabi rollarni boshqaring va ularning harakatlarini kuzating.", color: "#fa6705" },
];

const horecaSolutions = [
  "POS Terminal — buyurtma va to'lov",
  "Menyu va kategoriya boshqaruvi",
  "Zal xaritasi va stol holati",
  "Ofitsiant va oshpaz paneli",
  "Qarz daftar va mijozlar bazasi",
  "Kunlik / oylik hisobotlar",
  "Telegram bot orqali buyurtma",
];

const retailSolutions = [
  "Barcode skanerlash — tezkor sotuv",
  "Ombor nazorati va minimum stock",
  "Ta'minotchilar va buyurtmalar",
  "Narx tarixi va taqqoslash",
  "Kassa POS — naqd / karta / qarz",
  "Sotuv va foyda hisobotlari",
  "Partiya kuzatuvi va muddat nazorati",
];

const testimonials = [
  { text: "resca.uz bilan restoranimiz savdolari 40% ga oshdi. POS terminal juda tez va qulay ishlaydi.", name: "Aziz Karimov", role: "Restoran egasi, Toshkent", stars: 5 },
  { text: "Do'konimizdagi barcha mahsulotlarni barcode bilan boshqaryapmiz. Ombor hisobi aniq bo'ldi.", name: "Dilshod Rahimov", role: "Supermarket egasi, Samarqand", stars: 5 },
  { text: "Qarz daftar funksiyasi juda zo'r — endi hech qanday daftar yoki qog'oz kerak emas.", name: "Nodira Umarova", role: "Kafe egasi, Buxoro", stars: 5 },
];

type SolutionTab = "horeca" | "retail";

export default function Home() {
  useEffect(() => { document.title = "resca.uz — Restoran, Kafe va Supermarket uchun CRM va POS tizimi"; }, []);
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  const [activeTab, setActiveTab] = useState<SolutionTab>("horeca");
  const [currentTestimonial, setCurrentTestimonial] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTestimonial((p) => (p + 1) % testimonials.length), 5000);
    return () => clearInterval(timer);
  }, []);

  const handleGoToDashboard = () => {
    const role = user?.role;
    if (role === "owner") setLocation("/owner/dashboard");
    else if (role === "admin") setLocation("/admin/dashboard");
    else if (role === "shop_admin") setLocation("/retail/dashboard");
    else if (role === "waiter") setLocation("/waiter/tables");
    else setLocation("/login");
  };

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      {/* ─── Navbar ─── */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-zinc-100/90 dark:bg-zinc-900/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <button onClick={() => setLocation("/")} className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
            <img src="/logo.svg" alt="resca.uz" className="w-10 h-10" />
            <span className="font-bold text-xl tracking-tight">resca.uz</span>
          </button>
          <nav className="hidden md:flex items-center gap-1">
            <button onClick={() => setLocation("/")} className="px-4 py-2 text-[18px] font-medium text-foreground transition-colors rounded-lg">Bosh sahifa</button>
            <a href="#solutions" className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Yechimlar</a>
            <a href="#features" className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Imkoniyatlar</a>
            <button onClick={() => setLocation("/pricing")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Tariflar</button>
            <button onClick={() => setLocation("/contact")} className="px-4 py-2 text-[18px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Aloqa</button>
          </nav>
          <nav className="flex items-center gap-2">
            <button
              onClick={isAuthenticated ? handleGoToDashboard : () => setLocation("/login")}
              className="px-5 py-2.5 text-[18px] font-semibold bg-[#fa6705] hover:bg-[#e05a00] text-white rounded-xl transition-all"
            >
              {isAuthenticated ? "Boshqaruv paneli" : "Kirish"}
            </button>
            <ThemeToggle className="text-muted-foreground" />
          </nav>
        </div>
      </header>

      {/* ─── Hero ─── */}
      <section className="relative overflow-hidden py-20 sm:py-28 lg:py-32">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-[600px] h-[500px] bg-[#fa6705]/8 rounded-full blur-[100px]" />
          <div className="absolute top-20 right-1/4 w-[500px] h-[400px] bg-[#fa6705]/5 rounded-full blur-[100px]" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#fa6705]/10 text-[#fa6705] text-xs font-semibold tracking-wide uppercase mb-8">
              Biznesingizni avtomatlashtiring
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }}
            className="text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight leading-[1.15] mb-6"
          >
            Restoran va do'konlarni
            <br />
            avtomatlashtirish —{" "}
            <span className="bg-gradient-to-r from-[#fa6705] to-[#ff8c33] bg-clip-text text-transparent">
              resca bilan
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
            className="text-lg sm:text-xl text-muted-foreground max-w-3xl mx-auto mb-10 leading-relaxed"
          >
            Restoran va market uchun kassa, savdo va ombor hisobi bitta POS dasturida.
            Mahsulot qoldig'i, inventarizatsiya, mijozlar va xodimlarni boshqaring.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.3 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-20"
          >
            <button
              onClick={isAuthenticated ? handleGoToDashboard : () => setLocation("/login")}
              className="w-full sm:w-auto px-8 py-4 bg-[#fa6705] hover:bg-[#e05a00] text-white font-semibold rounded-xl transition-all text-base shadow-lg shadow-[#fa6705]/20 hover:shadow-xl hover:shadow-[#fa6705]/30 flex items-center justify-center gap-2"
            >
              Bepul boshlash
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
            </button>
            <a
              href="#solutions"
              className="w-full sm:w-auto px-8 py-4 bg-card hover:bg-muted border border-border text-foreground font-semibold rounded-xl transition-colors text-base text-center"
            >
              Demo ko'rish
            </a>
          </motion.div>

          {/* AI Features Showcase */}
          <motion.div
            initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.5 }}
            className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl mx-auto"
          >
            {/* AI Savdo Tahlili */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg group hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-9 h-9 rounded-xl bg-[#fa6705]/10 flex items-center justify-center">
                  <svg className="w-5 h-5 text-[#fa6705]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                </div>
                <span className="text-xs bg-[#fa6705]/10 text-[#fa6705] px-2.5 py-1 rounded-full font-semibold">AI Tahlil</span>
              </div>
              <h3 className="font-bold text-sm mb-2">Savdo va ombor tahlili</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">AI yordamida savdo dinamikasi, mahsulot aylanmasi va ombor samaradorligini chuqur tahlil qiling.</p>
              <div className="flex items-center gap-2 text-[10px] text-[#fa6705] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#fa6705] animate-pulse" />
                Real vaqtda ishlaydi
              </div>
            </div>

            {/* ML Bashoratlar */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg group hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-9 h-9 rounded-xl bg-[#ff8c33]/10 flex items-center justify-center">
                  <svg className="w-5 h-5 text-[#ff8c33]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
                </div>
                <span className="text-xs bg-[#ff8c33]/10 text-[#ff8c33] px-2.5 py-1 rounded-full font-semibold">ML Prognoz</span>
              </div>
              <h3 className="font-bold text-sm mb-2">Savdo prognozlari</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">Machine Learning algoritmlari orqali kelgusi hafta va oylik savdo hajmini, talab va taklifni oldindan bashorat qiling.</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-muted-foreground">Kelgusi hafta prognozi</span>
                  <span className="font-bold text-[#ff8c33]">+18%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                  <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-[#ff8c33] to-[#fa6705]" />
                </div>
              </div>
            </div>

            {/* AI Hisobotlar */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg group hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center">
                  <svg className="w-5 h-5 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </div>
                <span className="text-xs bg-blue-500/10 text-blue-500 px-2.5 py-1 rounded-full font-semibold">Smart Hisobot</span>
              </div>
              <h3 className="font-bold text-sm mb-2">AI hisobotlar</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">Sun'iy intellekt avtomatik ravishda sotuv, foyda, xarajat va trend hisobotlarini tayyorlab beradi.</p>
              <div className="flex gap-2">
                {["Kunlik", "Haftalik", "Oylik"].map((t) => (
                  <span key={t} className="text-[10px] px-2 py-1 rounded-md bg-blue-500/8 text-blue-500 font-medium">{t}</span>
                ))}
              </div>
            </div>

            {/* Talab-Taklif Prognozi */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg group hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-9 h-9 rounded-xl bg-purple-500/10 flex items-center justify-center">
                  <svg className="w-5 h-5 text-purple-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                </div>
                <span className="text-xs bg-purple-500/10 text-purple-500 px-2.5 py-1 rounded-full font-semibold">Prognoz</span>
              </div>
              <h3 className="font-bold text-sm mb-2">Talab va taklif prognozi</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">Qaysi mahsulotga talab oshishi yoki pasayishini AI oldindan aniqlaydi. Ortiqcha zaxira va deficit oldini olinadi.</p>
              <div className="flex items-center gap-2 text-[10px]">
                <span className="px-2 py-1 rounded-md bg-green-500/10 text-green-500 font-medium">Talab yuqori</span>
                <span className="px-2 py-1 rounded-md bg-red-500/10 text-red-500 font-medium">Zaxira kam</span>
              </div>
            </div>

            {/* Ombor AI */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg group hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-9 h-9 rounded-xl bg-[#e05a00]/10 flex items-center justify-center">
                  <svg className="w-5 h-5 text-[#e05a00]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
                </div>
                <span className="text-xs bg-[#e05a00]/10 text-[#e05a00] px-2.5 py-1 rounded-full font-semibold">Ombor AI</span>
              </div>
              <h3 className="font-bold text-sm mb-2">Ombor aqlli boshqaruvi</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">Qolmagan mahsulotlar avtomatik aniqlanadi, buyurtma takliflari beriladi va minimum stock darajasi AI tomonidan optimallashtiriladi.</p>
              <div className="flex items-center gap-2 text-[10px] text-[#e05a00] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#e05a00]" />
                Avtomatik ogohlantirish
              </div>
            </div>

            {/* Retseptlar AI */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg group hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-9 h-9 rounded-xl bg-green-500/10 flex items-center justify-center">
                  <svg className="w-5 h-5 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
                </div>
                <span className="text-xs bg-green-500/10 text-green-500 px-2.5 py-1 rounded-full font-semibold">Retsept AI</span>
              </div>
              <h3 className="font-bold text-sm mb-2">Mahsulot retseptlari</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">Ombordagi mavjud ingredientlar asosida AI tayyorlanishi mumkin bo'lgan taomlar retseptini taklif qiladi.</p>
              <div className="flex items-center gap-2 text-[10px]">
                <span className="px-2 py-1 rounded-md bg-green-500/8 text-green-500 font-medium">Mavjud: 24 retsept</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Solutions with Tabs ─── */}
      <section id="solutions" className="py-20 sm:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#fa6705]/10 text-[#fa6705] text-xs font-semibold tracking-wide uppercase mb-6">
              Yechimlar
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Har qanday biznes uchun mos yechim
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
              resca.uz turli sohalardagi biznes jarayonlarini avtomatlashtirish uchun mo'ljallangan.
            </p>
          </motion.div>

          {/* Tabs */}
          <div className="flex items-center justify-center gap-3 flex-wrap mb-12">
            {[
              { key: "horeca" as SolutionTab, label: "Restoran / Kafe", emoji: "🍽️", color: "#fa6705" },
              { key: "retail" as SolutionTab, label: "Market / Do'kon", emoji: "🛒", color: "#e05a00" },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2.5 px-6 py-3 rounded-xl text-sm font-semibold transition-all ${
                  activeTab === tab.key
                    ? "text-white shadow-lg"
                    : "bg-card border border-border text-muted-foreground hover:text-foreground"
                }`}
                style={activeTab === tab.key ? { background: tab.color, boxShadow: `0 8px 24px ${tab.color}30` } : undefined}
              >
                <span>{tab.emoji}</span>
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="grid lg:grid-cols-2 gap-10 items-center">
            <motion.div key={activeTab} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              <h3 className="text-2xl sm:text-3xl font-bold mb-4">
                {activeTab === "horeca" ? "Restoran va kafe uchun to'liq yechim" : "Supermarket va do'kon uchun kassa tizimi"}
              </h3>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                {activeTab === "horeca"
                  ? "POS terminal, menyu boshqaruvi, stollar xaritasi, ofitsiant paneli, qarz daftar va hisobotlar — restoran biznesini to'liq avtomatlashtiring."
                  : "Barcode skanerlash, ombor nazorati, ta'minotchi boshqaruvi, narx tarixi va kassa POS — do'kon biznesini zamonaviy tarzda boshqaring."
                }
              </p>
              <div className="space-y-3 mb-8">
                {(activeTab === "horeca" ? horecaSolutions : retailSolutions).map((item) => (
                  <div key={item} className="flex items-center gap-3 text-sm">
                    <div className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: activeTab === "horeca" ? "#fa670520" : "#e05a0020" }}>
                      <CheckIcon className="w-3 h-3" style={{ color: activeTab === "horeca" ? "#fa6705" : "#e05a00" } as any} />
                    </div>
                    <span className="text-foreground">{item}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setLocation("/login")}
                  className="px-6 py-3 rounded-xl text-sm font-semibold text-white transition-all"
                  style={{ background: activeTab === "horeca" ? "#fa6705" : "#e05a00" }}
                >
                  Bepul boshlash
                </button>
                <button
                  onClick={() => setLocation("/pricing")}
                  className="px-6 py-3 rounded-xl text-sm font-semibold bg-card border border-border text-foreground hover:bg-muted transition-colors"
                >
                  Tariflarni ko'rish
                </button>
              </div>
            </motion.div>

            {/* POS Demo */}
            <motion.div key={`demo-${activeTab}`} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              {activeTab === "horeca" ? (
                <div className="bg-card border border-border rounded-3xl p-6 shadow-xl">
                  <div className="flex items-center justify-between pb-4 border-b border-border mb-4">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-[#fa6705]/10 flex items-center justify-center text-sm">🍽️</div>
                      <span className="font-bold text-sm">Buyurtma #48 — 3-stol</span>
                    </div>
                    <span className="text-xs bg-green-600/15 text-green-500 px-3 py-1 rounded-full font-medium">Faol</span>
                  </div>
                  {[
                    { name: "Lag'mon (katta)", qty: 2, price: "28 000" },
                    { name: "Manti (8 dona)", qty: 1, price: "24 000" },
                    { name: "Choy (qora)", qty: 2, price: "6 000" },
                    { name: "Non", qty: 3, price: "6 000" },
                    { name: "Pepsi 0.5L", qty: 2, price: "10 000" },
                  ].map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-sm py-2.5 border-b border-border/30 last:border-0">
                      <span className="text-muted-foreground">{item.name} x{item.qty}</span>
                      <span className="font-medium">{item.price} so'm</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between font-bold mt-4 pt-4 border-t border-border text-lg">
                    <span>Jami</span>
                    <span className="text-[#fa6705]">74 000 so'm</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 mt-4">
                    <button className="py-3 rounded-xl bg-green-600/10 text-green-500 text-center text-sm font-semibold border border-green-500/20">Naqd to'lov</button>
                    <button className="py-3 rounded-xl bg-orange-600/10 text-orange-500 text-center text-sm font-semibold border border-orange-500/20">Qarzga yozish</button>
                  </div>
                </div>
              ) : (
                <div className="bg-card border border-border rounded-3xl p-6 shadow-xl">
                  <div className="flex items-center justify-between pb-4 border-b border-border mb-4">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-[#e05a00]/10 flex items-center justify-center text-sm">🛒</div>
                      <span className="font-bold text-sm">Kassa #1 — Sotuv</span>
                    </div>
                    <span className="text-xs bg-[#e05a00]/15 text-[#e05a00] px-3 py-1 rounded-full font-medium flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#e05a00] animate-pulse" />
                      Skanerlash
                    </span>
                  </div>
                  {[
                    { name: "Coca-Cola 1.5L", code: "4890008100234", price: "12 000" },
                    { name: "Oltin non", code: "4780012300567", price: "5 000" },
                    { name: "Tuxum (10 dona)", code: "4780098700891", price: "17 000" },
                    { name: "Sut 1L (Lactel)", code: "4820005120032", price: "14 000" },
                    { name: "Shakar 1kg", code: "4780034500123", price: "9 000" },
                  ].map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-sm py-2.5 border-b border-border/30 last:border-0">
                      <div>
                        <div className="text-foreground">{item.name}</div>
                        <div className="text-[10px] text-muted-foreground/60 font-mono">{item.code}</div>
                      </div>
                      <span className="font-medium">{item.price} so'm</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between font-bold mt-4 pt-4 border-t border-border text-lg">
                    <span>Jami (5 dona)</span>
                    <span className="text-[#e05a00]">57 000 so'm</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-4">
                    <button className="py-3 rounded-xl bg-green-600/10 text-green-500 text-center text-xs font-semibold border border-green-500/20">Naqd</button>
                    <button className="py-3 rounded-xl bg-blue-600/10 text-blue-500 text-center text-xs font-semibold border border-blue-500/20">Karta</button>
                    <button className="py-3 rounded-xl bg-orange-600/10 text-orange-500 text-center text-xs font-semibold border border-orange-500/20">Qarzga</button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ─── Features ─── */}
      <section id="features" className="py-20 sm:py-24 bg-muted/30 border-y border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#fa6705]/10 text-[#fa6705] text-xs font-semibold tracking-wide uppercase mb-6">
              Imkoniyatlar
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Biznesingizni o'stirish uchun kerakli barcha vositalar
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
              Har bir detal tadbirkorlar ehtiyojidan kelib chiqib ishlab chiqilgan.
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {allFeatures.map((f, i) => (
              <motion.div
                key={f.title}
                initial="hidden" whileInView="visible" viewport={{ once: true }} custom={i + 1} variants={fadeUp}
                className="group p-7 rounded-2xl bg-card border border-border hover:border-opacity-50 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
              >
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl mb-4 transition-transform group-hover:scale-110"
                  style={{ background: `${f.color}15` }}
                >
                  {f.icon}
                </div>
                <h3 className="font-bold text-base mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Business Types ─── */}
      <section id="verticals" className="py-20 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Turli yo'nalishdagi <span className="text-[#fa6705]">bizneslarga</span> mos keladi
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
              Restoran, kafe, supermarket va boshqa ko'plab yo'nalishlar uchun moslashtirilgan yechimlar.
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { emoji: "🍽️", title: "Restoran & Kafe", desc: "POS terminal, menyu, stollar xaritasi va buyurtma boshqaruvi", color: "#fa6705", bg: "from-[#fa6705]/10 to-[#fa6705]/5" },
              { emoji: "🛒", title: "Market & Do'kon", desc: "Barcode skanerlash, ombor nazorati va kassa tizimi", color: "#e05a00", bg: "from-[#e05a00]/10 to-[#e05a00]/5" },
              { emoji: "🍕", title: "Fastfood", desc: "Tezkor buyurtma, yetkazib berish va paketli savdo", color: "#ff8c33", bg: "from-[#ff8c33]/10 to-[#ff8c33]/5" },
              { emoji: "📦", title: "Ulgurji savdo", desc: "Partiyaviy sotuv, ta'minotchilar bilan hisob-kitob va narx boshqaruvi", color: "#c85200", bg: "from-[#c85200]/10 to-[#c85200]/5" },
            ].map((item, i) => (
              <motion.div
                key={item.title}
                initial="hidden" whileInView="visible" viewport={{ once: true }} custom={i + 1} variants={fadeUp}
                className={`group relative rounded-3xl border border-border bg-gradient-to-b ${item.bg} p-7 text-center transition-all duration-300 hover:-translate-y-2 hover:shadow-xl cursor-default overflow-hidden`}
              >
                <div className="text-5xl mb-4 group-hover:scale-110 transition-transform">{item.emoji}</div>
                <h3 className="font-bold text-base mb-2">{item.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Telegram Bot ─── */}
      <section className="py-20 sm:py-24 bg-white dark:bg-zinc-950 text-foreground border-y border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}>
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-500/20 text-blue-500 dark:text-blue-400 text-xs font-semibold tracking-wide uppercase mb-6">
                Telegram Integratsiya
              </span>
              <h2 className="text-3xl sm:text-4xl font-bold mb-5 text-foreground">
                Telegram botingizdan kelgan buyurtmalar POS ichida boshqariladi
              </h2>
              <p className="text-muted-foreground leading-relaxed mb-8">
                Mijoz Telegram orqali menyuni ko'radi, manzil va telefonini qoldiradi,
                to'lov turini tanlaydi — buyurtma POS ga tushadi, operator alohida oynaga o'tmasdan boshqaradi.
              </p>
              <div className="space-y-3">
                {["Mijoz Telegram orqali buyurtma beradi", "Buyurtma POS ga avtomatik tushadi", "Dastavkachi ko'radi va yetkazadi"].map((item, i) => (
                  <div key={item} className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-full bg-blue-500/20 text-blue-500 dark:text-blue-400 flex items-center justify-center text-xs font-bold">{i + 1}</div>
                    <span className="text-foreground text-sm">{item}</span>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={2} variants={fadeUp}>
              <div className="bg-zinc-100 dark:bg-zinc-800 rounded-3xl p-6 border border-zinc-200 dark:border-zinc-700">
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center">
                    <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 1 0 24 12 12.017 12.017 0 0 0 11.944 0Zm4.96 8.284-2.085 9.818c-.157.709-.57.88-1.154.548l-3.18-2.34-1.534 1.476c-.169.17-.312.311-.64.311l.228-3.221 5.879-5.313c.256-.228-.055-.354-.397-.126L8.29 14.5l-3.099-.97c-.674-.21-.686-.674.14-.998l12.09-4.665c.562-.204 1.054.138.483 1.417Z" /></svg>
                  </div>
                  <div>
                    <div className="text-foreground font-semibold text-sm">Delivery Bot</div>
                    <div className="text-muted-foreground text-xs">Yangi buyurtma</div>
                  </div>
                  <span className="ml-auto text-xs bg-blue-500/20 text-blue-500 dark:text-blue-400 px-3 py-1 rounded-full">Telegram</span>
                </div>
                <div className="bg-white dark:bg-zinc-900 rounded-xl p-4 space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Lag'mon x2</span>
                    <span className="text-foreground font-medium">28 000</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Somsa x4</span>
                    <span className="text-foreground font-medium">16 000</span>
                  </div>
                  <div className="border-t border-zinc-200 dark:border-zinc-700 pt-3 flex justify-between">
                    <span className="text-foreground font-semibold">Jami</span>
                    <span className="text-blue-500 dark:text-blue-400 font-bold">44 000 so'm</span>
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <button className="flex-1 py-2.5 rounded-xl bg-green-600/10 text-green-600 dark:text-green-400 text-xs font-semibold border border-green-500/20">Qabul qilish</button>
                  <button className="flex-1 py-2.5 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400 text-xs font-semibold border border-red-500/20">Rad etish</button>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ─── Testimonials ─── */}
      <section className="py-20 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500/10 text-amber-500 text-xs font-semibold tracking-wide uppercase mb-6">
              Mijozlarimiz fikri
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Bizning tizimimizdan foydalanayotgan tadbirkorlar tajribasi
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Yuzlab tadbirkorlar bizning tizimimiz yordamida o'z bizneslarini yangi bosqichga olib chiqishdi.
            </p>
          </motion.div>

          <div className="max-w-2xl mx-auto">
            <motion.div
              key={currentTestimonial}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="bg-card border border-border rounded-3xl p-8 sm:p-10 text-center"
            >
              <div className="flex items-center justify-center gap-1 mb-5">
                {Array.from({ length: testimonials[currentTestimonial].stars }).map((_, i) => (
                  <svg key={i} className="w-5 h-5 text-amber-400" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
                ))}
              </div>
              <p className="text-base sm:text-lg text-foreground leading-relaxed mb-6 italic">
                "{testimonials[currentTestimonial].text}"
              </p>
              <div className="flex items-center justify-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#fa6705]/10 text-[#fa6705] flex items-center justify-center font-bold text-sm">
                  {testimonials[currentTestimonial].name.charAt(0)}
                </div>
                <div className="text-left">
                  <div className="font-semibold text-sm">{testimonials[currentTestimonial].name}</div>
                  <div className="text-xs text-muted-foreground">{testimonials[currentTestimonial].role}</div>
                </div>
              </div>
            </motion.div>

            <div className="flex items-center justify-center gap-2 mt-6">
              {testimonials.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrentTestimonial(i)}
                  className={`w-2.5 h-2.5 rounded-full transition-all ${i === currentTestimonial ? "bg-[#fa6705] w-6" : "bg-border hover:bg-muted-foreground/50"}`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ─── CTA ─── */}
      <section className="py-20 sm:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}
            className="relative rounded-3xl overflow-hidden p-10 sm:p-16 text-center bg-gradient-to-br from-[#fa6705] via-[#e05a00] to-[#c85200]"
          >
            <div className="absolute inset-0 pointer-events-none opacity-20">
              <div className="absolute top-0 right-0 w-72 h-72 rounded-full blur-3xl bg-white/30" />
              <div className="absolute bottom-0 left-0 w-56 h-56 rounded-full blur-3xl bg-white/20" />
            </div>
            <div className="relative">
              <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-white">Hoziroq boshlang</h2>
              <p className="text-white/80 max-w-lg mx-auto mb-8 text-lg">
                10 kunlik bepul sinov — karta ma'lumotlari talab qilinmaydi.
                Restoran yoki do'kon — qaysi yo'nalish bo'lmasin.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                <button
                  onClick={() => setLocation("/login")}
                  className="w-full sm:w-auto px-8 py-4 bg-white text-[#fa6705] font-bold rounded-xl transition-all text-base hover:shadow-xl shadow-lg flex items-center justify-center gap-2"
                >
                  Bepul boshlash
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                </button>
                <a
                  href="tel:+998999649695"
                  className="w-full sm:w-auto px-8 py-4 bg-white/10 hover:bg-white/20 border border-white/30 text-white font-semibold rounded-xl transition-colors text-base text-center"
                >
                  Bog'lanish: +998 99 964 96 95
                </a>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Footer ─── */}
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
                <a href="tel:+998999649695" className="w-10 h-10 rounded-xl bg-[#fa6705]/10 text-[#fa6705] flex items-center justify-center hover:bg-[#fa6705]/20 transition-colors">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                </a>
                <a href="mailto:webtexnogroup@gmail.com" className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center hover:bg-purple-500/20 transition-colors">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                </a>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#fa6705]" /> Restoran & Kafe
              </h4>
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                {["POS Terminal", "Menyu boshqaruvi", "Zal va stollar", "Qarz daftar", "Hisobotlar"].map((item) => (
                  <li key={item} className="hover:text-foreground transition-colors cursor-default">{item}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#e05a00]" /> Supermarket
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
              <span className="text-[#fa6705] font-medium">Restoran</span>
              <span>+</span>
              <span className="text-[#e05a00] font-medium">Do'kon</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span>v3.0</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

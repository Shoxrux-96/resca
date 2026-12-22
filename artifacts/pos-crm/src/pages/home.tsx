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
  { icon: "📊", title: "Real vaqtda tahlillar", desc: "Savdo dinamikasi va foyda haqida soniyali hisobotlar oling.", color: "#E0714F" },
  { icon: "☁️", title: "Bulutli kassa", desc: "Savdo va to'lov ma'lumotlarini serverda saqlang. Ishlash uchun internet aloqasi kerak.", color: "#3b82f6" },
  { icon: "📱", title: "Mobil boshqaruv", desc: "Istalgan joydan turib do'koningizni telefon orqali boshqaring.", color: "#10b981" },
  { icon: "📦", title: "Ombor va inventarizatsiya", desc: "Mahsulotlar qoldiqini avtomatik nazorat qiling va kamayganda xabar oling.", color: "#f59e0b" },
  { icon: "👥", title: "Mijozlar sadoqati", desc: "Keshbeklar, promokodlar va sovg'a voucherlari bilan mijozlarni ushlab qoling.", color: "#8b5cf6" },
  { icon: "👤", title: "Xodimlar va rollar", desc: "Kassir, menejer kabi rollarni boshqaring va ularning harakatlarini kuzating.", color: "#ef4444" },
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
            <img src="/favicon.png" alt="resca.uz" className="w-10 h-10 rounded-lg object-cover" />
            <span className="font-bold text-xl tracking-tight">resca.uz</span>
          </button>
          <nav className="hidden md:flex items-center gap-1">
            <button onClick={() => setLocation("/")} className="px-4 py-2 text-[15px] font-medium text-foreground transition-colors rounded-lg">Bosh sahifa</button>
            <a href="#features" className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Imkoniyatlar</a>
            <a href="#solutions" className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Yechimlar</a>
            <button onClick={() => setLocation("/pricing")} className="px-4 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg">Tariflar</button>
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

      {/* ─── Hero ─── */}
      <section className="relative overflow-hidden py-20 sm:py-28 lg:py-32">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-[600px] h-[500px] bg-[#E0714F]/6 rounded-full blur-[100px]" />
          <div className="absolute top-20 right-1/4 w-[500px] h-[400px] bg-emerald-500/6 rounded-full blur-[100px]" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#E0714F]/10 text-[#E0714F] text-xs font-semibold tracking-wide uppercase mb-8">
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
            <span className="bg-gradient-to-r from-[#E0714F] to-emerald-500 bg-clip-text text-transparent">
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
              className="w-full sm:w-auto px-8 py-4 bg-[#E0714F] hover:bg-[#D06040] text-white font-semibold rounded-xl transition-all text-base shadow-lg shadow-[#E0714F]/20 hover:shadow-xl hover:shadow-[#E0714F]/30 flex items-center justify-center gap-2"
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

          {/* Dashboard Mockups */}
          <motion.div
            initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.5 }}
            className="grid md:grid-cols-3 gap-4 max-w-5xl mx-auto"
          >
            {/* POS Card */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs bg-[#E0714F]/10 text-[#E0714F] px-2.5 py-1 rounded-full font-medium">resca.uz</span>
              </div>
              <div className="text-xs text-muted-foreground mb-2">Restoran POS</div>
              {[
                { name: "Lag'mon x2", price: "28 000" },
                { name: "Manti x1", price: "24 000" },
                { name: "Choy x3", price: "9 000" },
              ].map((item) => (
                <div key={item.name} className="flex justify-between text-sm py-1.5 border-b border-border/40 last:border-0">
                  <span className="text-muted-foreground">{item.name}</span>
                  <span className="font-medium">{item.price}</span>
                </div>
              ))}
              <div className="flex justify-between font-bold mt-2 pt-2 border-t border-border">
                <span>Jami</span>
                <span className="text-[#E0714F]">61 000 so'm</span>
              </div>
            </div>

            {/* Stats Card */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs bg-emerald-500/10 text-emerald-500 px-2.5 py-1 rounded-full font-medium">resca.uz</span>
              </div>
              <div className="text-xs text-muted-foreground mb-3">Bugungi savdo</div>
              <div className="text-3xl font-bold text-foreground mb-1">4 850 000</div>
              <div className="text-xs text-muted-foreground mb-4">so'm</div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-emerald-500 font-semibold flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
                  +12%
                </span>
                <span className="text-muted-foreground">kechagiga nisbatan</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="text-center p-2 rounded-lg bg-muted/50">
                  <div className="text-sm font-bold">48</div>
                  <div className="text-[10px] text-muted-foreground">Sotuv</div>
                </div>
                <div className="text-center p-2 rounded-lg bg-muted/50">
                  <div className="text-sm font-bold">12</div>
                  <div className="text-[10px] text-muted-foreground">Qarz</div>
                </div>
                <div className="text-center p-2 rounded-lg bg-muted/50">
                  <div className="text-sm font-bold">3</div>
                  <div className="text-[10px] text-muted-foreground">Qaytarish</div>
                </div>
              </div>
            </div>

            {/* Barcode Card */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left shadow-lg">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs bg-blue-500/10 text-blue-500 px-2.5 py-1 rounded-full font-medium">resca.uz</span>
              </div>
              <div className="text-xs text-muted-foreground mb-2">Market kassasi</div>
              {[
                { name: "Coca-Cola 1.5L", code: "4890008..", price: "12 000" },
                { name: "Oltin non", code: "4780012..", price: "5 000" },
                { name: "Tuxum 10 dona", code: "4780098..", price: "17 000" },
              ].map((item) => (
                <div key={item.name} className="flex justify-between text-sm py-1.5 border-b border-border/40 last:border-0">
                  <div>
                    <div className="text-muted-foreground">{item.name}</div>
                    <div className="text-[10px] text-muted-foreground/60 font-mono">{item.code}</div>
                  </div>
                  <span className="font-medium">{item.price}</span>
                </div>
              ))}
              <div className="flex justify-between font-bold mt-2 pt-2 border-t border-border">
                <span>Jami</span>
                <span className="text-emerald-500">34 000 so'm</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Business Types ─── */}
      <section id="verticals" className="py-20 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Turli yo'nalishdagi <span className="text-[#E0714F]">bizneslarga</span> mos keladi
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
              Restoran, kafe, supermarket va boshqa ko'plab yo'nalishlar uchun moslashtirilgan yechimlar.
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { emoji: "🍽️", title: "Restoran & Kafe", desc: "POS terminal, menyu, stollar xaritasi va buyurtma boshqaruvi", color: "#E0714F", bg: "from-[#E0714F]/10 to-[#E0714F]/5" },
              { emoji: "🛒", title: "Market & Do'kon", desc: "Barcode skanerlash, ombor nazorati va kassa tizimi", color: "#10b981", bg: "from-emerald-500/10 to-emerald-500/5" },
              { emoji: "🍕", title: "Fastfood", desc: "Tezkor buyurtma, yetkazib berish va paketli savdo", color: "#f59e0b", bg: "from-amber-500/10 to-amber-500/5" },
              { emoji: "🧁", title: "Qandolatxona", desc: "Mahsulot partiyalari, muddat nazorati va chegirmalar", color: "#8b5cf6", bg: "from-purple-500/10 to-purple-500/5" },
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

      {/* ─── Features ─── */}
      <section id="features" className="py-20 sm:py-24 bg-muted/30 border-y border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#E0714F]/10 text-[#E0714F] text-xs font-semibold tracking-wide uppercase mb-6">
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

      {/* ─── Solutions with Tabs ─── */}
      <section id="solutions" className="py-20 sm:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/10 text-emerald-500 text-xs font-semibold tracking-wide uppercase mb-6">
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
              { key: "horeca" as SolutionTab, label: "Restoran / Kafe", emoji: "🍽️", color: "#E0714F" },
              { key: "retail" as SolutionTab, label: "Market / Do'kon", emoji: "🛒", color: "#10b981" },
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
                    <div className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: activeTab === "horeca" ? "#E0714F20" : "#10b98120" }}>
                      <CheckIcon className="w-3 h-3" style={{ color: activeTab === "horeca" ? "#E0714F" : "#10b981" } as any} />
                    </div>
                    <span className="text-foreground">{item}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setLocation("/login")}
                  className="px-6 py-3 rounded-xl text-sm font-semibold text-white transition-all"
                  style={{ background: activeTab === "horeca" ? "#E0714F" : "#10b981" }}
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
                      <div className="w-8 h-8 rounded-lg bg-[#E0714F]/10 flex items-center justify-center text-sm">🍽️</div>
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
                    <span className="text-[#E0714F]">74 000 so'm</span>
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
                      <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-sm">🛒</div>
                      <span className="font-bold text-sm">Kassa #1 — Sotuv</span>
                    </div>
                    <span className="text-xs bg-emerald-600/15 text-emerald-500 px-3 py-1 rounded-full font-medium flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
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
                    <span className="text-emerald-500">57 000 so'm</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-4">
                    <button className="py-3 rounded-xl bg-emerald-600/10 text-emerald-500 text-center text-xs font-semibold border border-emerald-500/20">Naqd</button>
                    <button className="py-3 rounded-xl bg-blue-600/10 text-blue-500 text-center text-xs font-semibold border border-blue-500/20">Karta</button>
                    <button className="py-3 rounded-xl bg-orange-600/10 text-orange-500 text-center text-xs font-semibold border border-orange-500/20">Qarzga</button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ─── Telegram Bot ─── */}
      <section className="py-20 sm:py-24 bg-zinc-900 dark:bg-zinc-950 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}>
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-500/20 text-blue-400 text-xs font-semibold tracking-wide uppercase mb-6">
                Telegram Integratsiya
              </span>
              <h2 className="text-3xl sm:text-4xl font-bold mb-5 text-white">
                Telegram botingizdan kelgan buyurtmalar POS ichida boshqariladi
              </h2>
              <p className="text-zinc-400 leading-relaxed mb-8">
                Mijoz Telegram orqali menyuni ko'radi, manzil va telefonini qoldiradi,
                to'lov turini tanlaydi — buyurtma POS ga tushadi, operator alohida oynaga o'tmasdan boshqaradi.
              </p>
              <div className="space-y-3">
                {["Mijoz Telegram orqali buyurtma beradi", "Buyurtma POS ga avtomatik tushadi", "Dastavkachi ko'radi va yetkazadi"].map((item, i) => (
                  <div key={item} className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center text-xs font-bold">{i + 1}</div>
                    <span className="text-zinc-300 text-sm">{item}</span>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={2} variants={fadeUp}>
              <div className="bg-zinc-800 rounded-3xl p-6 border border-zinc-700">
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center">
                    <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 1 0 24 12 12.017 12.017 0 0 0 11.944 0Zm4.96 8.284-2.085 9.818c-.157.709-.57.88-1.154.548l-3.18-2.34-1.534 1.476c-.169.17-.312.311-.64.311l.228-3.221 5.879-5.313c.256-.228-.055-.354-.397-.126L8.29 14.5l-3.099-.97c-.674-.21-.686-.674.14-.998l12.09-4.665c.562-.204 1.054.138.483 1.417Z" /></svg>
                  </div>
                  <div>
                    <div className="text-white font-semibold text-sm">Delivery Bot</div>
                    <div className="text-zinc-500 text-xs">Yangi buyurtma</div>
                  </div>
                  <span className="ml-auto text-xs bg-blue-500/20 text-blue-400 px-3 py-1 rounded-full">Telegram</span>
                </div>
                <div className="bg-zinc-900 rounded-xl p-4 space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Lag'mon x2</span>
                    <span className="text-white font-medium">28 000</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Somsa x4</span>
                    <span className="text-white font-medium">16 000</span>
                  </div>
                  <div className="border-t border-zinc-700 pt-3 flex justify-between">
                    <span className="text-zinc-300 font-semibold">Jami</span>
                    <span className="text-blue-400 font-bold">44 000 so'm</span>
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <button className="flex-1 py-2.5 rounded-xl bg-green-600/20 text-green-400 text-xs font-semibold">Qabul qilish</button>
                  <button className="flex-1 py-2.5 rounded-xl bg-red-600/20 text-red-400 text-xs font-semibold">Rad etish</button>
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
                <div className="w-10 h-10 rounded-full bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center font-bold text-sm">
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
                  className={`w-2.5 h-2.5 rounded-full transition-all ${i === currentTestimonial ? "bg-[#E0714F] w-6" : "bg-border hover:bg-muted-foreground/50"}`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ─── Pricing Preview ─── */}
      <section className="py-20 sm:py-24 bg-muted/30 border-y border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-purple-500/10 text-purple-500 text-xs font-semibold tracking-wide uppercase mb-6">
              Narxlar
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">Shaffof va qulay tariflar</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Hech qanday yashirin to'lovlarsiz. Biznesingiz hajmiga qarab o'zingizga mos tarifni tanlang.
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-3 gap-6 max-w-4xl mx-auto mb-10">
            {[
              { name: "Free", price: "Bepul", desc: "10 kunlik sinov", color: "#64748b", popular: false },
              { name: "Standart", price: "299 000 so'm", desc: "oyiga", color: "#E0714F", popular: true },
              { name: "Premium", price: "599 000 so'm", desc: "oyiga", color: "#10b981", popular: false },
            ].map((plan, i) => (
              <motion.div
                key={plan.name}
                initial="hidden" whileInView="visible" viewport={{ once: true }} custom={i + 1} variants={fadeUp}
                className={`relative rounded-2xl p-7 text-center transition-all duration-300 hover:-translate-y-1 ${
                  plan.popular
                    ? "bg-card border-2 border-[#E0714F]/40 shadow-xl shadow-[#E0714F]/10"
                    : "bg-card border border-border hover:shadow-lg"
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="px-4 py-1 rounded-full bg-[#E0714F] text-white text-xs font-semibold shadow-lg">Mashhur</span>
                  </div>
                )}
                <h3 className="font-bold text-lg mb-2">{plan.name}</h3>
                <div className="text-2xl font-bold mb-1" style={{ color: plan.color }}>{plan.price}</div>
                <div className="text-xs text-muted-foreground mb-5">{plan.desc}</div>
                <button
                  onClick={() => setLocation("/pricing")}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all"
                  style={plan.popular ? { background: "#E0714F", color: "white" } : { background: "var(--muted)", color: "var(--foreground)" }}
                >
                  Batafsil ko'rish
                </button>
              </motion.div>
            ))}
          </div>

          <div className="text-center">
            <button
              onClick={() => setLocation("/pricing")}
              className="inline-flex items-center gap-2 text-[#E0714F] font-semibold text-sm hover:underline"
            >
              Barcha tariflarni ko'rish
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
            </button>
          </div>
        </div>
      </section>

      {/* ─── CTA ─── */}
      <section className="py-20 sm:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}
            className="relative rounded-3xl overflow-hidden p-10 sm:p-16 text-center bg-gradient-to-br from-[#E0714F] via-[#D06040] to-emerald-600"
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
                  className="w-full sm:w-auto px-8 py-4 bg-white text-[#E0714F] font-bold rounded-xl transition-all text-base hover:shadow-xl shadow-lg flex items-center justify-center gap-2"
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
                <img src="/favicon.png" alt="resca.uz" className="w-11 h-11 rounded-xl object-cover" />
                <span className="font-bold text-xl text-foreground">resca.uz</span>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed mb-5 max-w-sm">
                Restoran, kafe va supermarket biznesini raqamlashtirish uchun zamonaviy CRM va POS tizimi. O'zbekiston bo'ylab 24/7 xizmat.
              </p>
              <div className="flex items-center gap-3">
                <a href="https://t.me/webtexnogroup" target="_blank" rel="noopener noreferrer" className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center hover:bg-blue-500/20 transition-colors">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 1 0 24 12 12.017 12.017 0 0 0 11.944 0Zm4.96 8.284-2.085 9.818c-.157.709-.57.88-1.154.548l-3.18-2.34-1.534 1.476c-.169.17-.312.311-.64.311l.228-3.221 5.879-5.313c.256-.228-.055-.354-.397-.126L8.29 14.5l-3.099-.97c-.674-.21-.686-.674.14-.998l12.09-4.665c.562-.204 1.054.138.483 1.417Z" /></svg>
                </a>
                <a href="tel:+998999649695" className="w-10 h-10 rounded-xl bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center hover:bg-[#E0714F]/20 transition-colors">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                </a>
                <a href="mailto:webtexnogroup@gmail.com" className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center hover:bg-purple-500/20 transition-colors">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                </a>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#E0714F]" /> Restoran & Kafe
              </h4>
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                {["POS Terminal", "Menyu boshqaruvi", "Zal va stollar", "Qarz daftar", "Hisobotlar"].map((item) => (
                  <li key={item} className="hover:text-foreground transition-colors cursor-default">{item}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Supermarket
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
              <span className="text-[#E0714F] font-medium">Restoran</span>
              <span>+</span>
              <span className="text-emerald-500 font-medium">Do'kon</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span>v3.0</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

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

const horecaFeatures = [
  { icon: "🖥️", title: "POS Terminal", desc: "Buyurtmalarni qabul qilish, savat boshqaruvi, naqd va qarzga sotish — bir ekranda." },
  { icon: "📋", title: "Menyu Boshqaruvi", desc: "Menyu yaratish, kategoriya, narx belgilash, rasm yuklash va mavjudlik holati." },
  { icon: "🪑", title: "Zal va Stollar", desc: "Restoran zali xaritasi, stollar holati, ofitsiantlar uchun real-vaqtli panel." },
  { icon: "👥", title: "Mijozlar Bazasi", desc: "Mijozlarni ro'yxatdan o'tkazish, qidiruv va qarz holati tarixini kuzatish." },
  { icon: "📒", title: "Qarz Daftar", desc: "Qarzga bergan buyurtmalarni kuzatish, qisman yoki to'liq to'lash." },
  { icon: "📊", title: "Hisobot va Tahlil", desc: "Kunlik daromad, eng ko'p sotilgan mahsulotlar va batafsil statistika." },
];

const retailFeatures = [
  { icon: "📱", title: "Barcode Skanerlash", desc: "Shtrix-kod bilan mahsulotni tezkor topish, kassada skanerlash va sotuv." },
  { icon: "📦", title: "Ombor Boshqaruvi", desc: "Tovar qoldiq nazorati, minimum stock ogohlantirish, partiya kuzatuvi." },
  { icon: "🚚", title: "Ta'minotchilar", desc: "Ta'minotchilar bazasi, buyurtmalar yaratish va yetkazib berish kuzatuvi." },
  { icon: "📈", title: "Narx Tarixi", desc: "Har bir mahsulot narxi o'zgarishi, xarid va sotuv taqqoslash grafigi." },
  { icon: "🖥️", title: "Kassa POS", desc: "Tezkor sotuv terminali — barcode skanerlash, chegirma va to'lov qabul qilish." },
  { icon: "📊", title: "Hisobot va Tahlil", desc: "Sotuv, foyda, ombor qoldiq va xarajat hisobotlari bir joyda." },
];

const horecaRoles = [
  { title: "Egasi / Admin", desc: "Barcha filiallar, hisobotlar, hodimlar nazorati, tarif boshqaruvi", color: "#E0714F" },
  { title: "Kassir", desc: "POS terminalda buyurtma qabul qilish va to'lov olish", color: "#f59e0b" },
  { title: "Ofitsiant", desc: "Stol va zal bo'yicha buyurtmalarni tezkor boshqarish", color: "#3b82f6" },
  { title: "Oshpaz", desc: "Oshxonaga kelgan buyurtmalarni ko'rish va bajarish", color: "#ef4444" },
  { title: "Dastavkachi", desc: "Yetkazib berish buyurtmalarini olish va kuzatish", color: "#8b5cf6" },
];

const retailRoles = [
  { title: "Do'kon Admin", desc: "Do'kon boshqaruvi, hodimlar, hisobotlar va sozlamalar", color: "#10b981" },
  { title: "Kassir", desc: "Barcode skanerlash, tezkor sotuv va to'lov qabul qilish", color: "#f59e0b" },
  { title: "Ombor Mudiri", desc: "Tovar qoldiq nazorati, ta'minotchi buyurtmalari", color: "#3b82f6" },
  { title: "Do'kon Dastavkachisi", desc: "Tovar yetkazib berish va qabul qilish", color: "#8b5cf6" },
  { title: "Ishchi", desc: "Kundalik do'kon operatsiyalari va mahsulot joylashtirish", color: "#64748b" },
];

export default function Home() {
  useEffect(() => { document.title = "resca.uz — Restoran, Kafe va Supermarket uchun CRM va POS tizimi"; }, []);
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  const [hoveredFeature, setHoveredFeature] = useState<string | null>(null);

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
          <div className="flex items-center gap-2.5">
            <img src="/favicon.png" alt="resca.uz" className="w-10 h-10 rounded-lg object-cover" />
            <span className="font-semibold text-lg tracking-tight">resca.uz</span>
          </div>
          <nav className="hidden md:flex items-center gap-1">
            <a href="#verticals" className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg">Yo'nalishlar</a>
            <a href="#horeca" className="px-3 py-2 text-sm text-muted-foreground hover:text-[#E0714F] transition-colors rounded-lg">Restoran & Kafe</a>
            <a href="#retail" className="px-3 py-2 text-sm text-muted-foreground hover:text-emerald-500 transition-colors rounded-lg">Supermarket</a>
            <a href="#roles" className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg">Rollar</a>
          </nav>
          <nav className="flex items-center gap-1">
            <button
              onClick={isAuthenticated ? handleGoToDashboard : () => setLocation("/login")}
              className="px-4 py-2 text-sm font-medium bg-[#E0714F] hover:bg-[#D06040] text-white rounded-lg transition-colors"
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
          <div className="absolute top-0 left-1/4 w-[500px] h-[400px] bg-[#E0714F]/8 rounded-full blur-3xl" />
          <div className="absolute top-20 right-1/4 w-[400px] h-[350px] bg-emerald-500/8 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-card border border-border mb-8">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#E0714F]">
                <span className="w-2 h-2 rounded-full bg-[#E0714F]" /> Restoran & Kafe
              </span>
              <span className="w-px h-4 bg-border" />
              <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-500">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Supermarket & Do'kon
              </span>
            </div>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-tight mb-6"
          >
            Biznesingizni bitta
            <br />
            <span className="bg-gradient-to-r from-[#E0714F] via-amber-500 to-emerald-500 bg-clip-text text-transparent">
              platformadan boshqaring
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="text-lg sm:text-xl text-muted-foreground max-w-3xl mx-auto mb-10 leading-relaxed"
          >
            resca.uz — restoran, kafe va supermarket uchun to'liq CRM va POS tizimi.
            Buyurtmalar, mahsulotlar, ombor, mijozlar va qarzlarni bitta joydan boshqaring.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-16"
          >
            <button
              onClick={isAuthenticated ? handleGoToDashboard : () => setLocation("/login")}
              className="w-full sm:w-auto px-8 py-3.5 bg-gradient-to-r from-[#E0714F] to-[#D06040] hover:from-[#D06040] hover:to-[#C05030] text-white font-medium rounded-xl transition-all text-sm shadow-lg shadow-[#E0714F]/20 hover:shadow-xl hover:shadow-[#E0714F]/30"
            >
              Bepul boshlash
            </button>
            <a
              href="#verticals"
              className="w-full sm:w-auto px-8 py-3.5 bg-card hover:bg-card/80 border border-border text-foreground font-medium rounded-xl transition-colors text-sm text-center"
            >
              Batafsil ma'lumot
            </a>
          </motion.div>

          {/* Mini POS Cards side by side */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.4 }}
            className="grid md:grid-cols-2 gap-5 max-w-4xl mx-auto"
          >
            {/* HoReCa mini card */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left hover:border-[#E0714F]/40 transition-all hover:shadow-lg hover:shadow-[#E0714F]/5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center text-sm">🍽️</div>
                  <span className="font-semibold text-sm">Buyurtma #24</span>
                </div>
                <span className="text-xs bg-[#E0714F]/15 text-[#E0714F] px-2 py-0.5 rounded-full">Restoran</span>
              </div>
              {[
                { name: "Lag'mon", qty: 2, price: "28 000" },
                { name: "Choy (limon)", qty: 3, price: "9 000" },
                { name: "Non", qty: 2, price: "4 000" },
              ].map((item) => (
                <div key={item.name} className="flex items-center justify-between text-sm py-1.5 border-b border-border/50 last:border-0">
                  <span className="text-muted-foreground">{item.name} x{item.qty}</span>
                  <span className="font-medium">{item.price}</span>
                </div>
              ))}
              <div className="flex items-center justify-between font-semibold mt-3 pt-2 border-t border-border">
                <span>Jami</span>
                <span className="text-[#E0714F]">41 000 so'm</span>
              </div>
            </div>

            {/* Retail mini card */}
            <div className="bg-card border border-border rounded-2xl p-5 text-left hover:border-emerald-500/40 transition-all hover:shadow-lg hover:shadow-emerald-500/5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center text-sm">🛒</div>
                  <span className="font-semibold text-sm">Kassa #1</span>
                </div>
                <span className="text-xs bg-emerald-500/15 text-emerald-500 px-2 py-0.5 rounded-full">Do'kon</span>
              </div>
              {[
                { name: "Coca-Cola 1.5L", code: "4890008...", price: "12 000" },
                { name: "Oltin non", code: "4780012...", price: "5 000" },
                { name: "Tuxum (10 dona)", code: "4780098...", price: "17 000" },
              ].map((item) => (
                <div key={item.name} className="flex items-center justify-between text-sm py-1.5 border-b border-border/50 last:border-0">
                  <div>
                    <span className="text-muted-foreground">{item.name}</span>
                    <span className="text-xs text-muted-foreground/60 ml-2 font-mono">{item.code}</span>
                  </div>
                  <span className="font-medium">{item.price}</span>
                </div>
              ))}
              <div className="flex items-center justify-between font-semibold mt-3 pt-2 border-t border-border">
                <span>Jami</span>
                <span className="text-emerald-500">34 000 so'm</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Stats ─── */}
      <section className="py-14 border-y border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-2 md:grid-cols-4 gap-8">
          {[
            { value: "2", label: "Yo'nalish", sub: "Restoran & Do'kon" },
            { value: "10+", label: "Rollar", sub: "Har bir xodim uchun" },
            { value: "100%", label: "O'zbek tilida", sub: "To'liq mahalliy" },
            { value: "24/7", label: "Uzluksiz ishlash", sub: "Har doim tayyor" },
          ].map((s, i) => (
            <motion.div
              key={s.label}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              custom={i}
              variants={fadeUp}
              className="text-center"
            >
              <div className="text-3xl sm:text-4xl font-bold bg-gradient-to-r from-[#E0714F] to-emerald-500 bg-clip-text text-transparent mb-1">{s.value}</div>
              <div className="text-sm font-medium text-foreground">{s.label}</div>
              <div className="text-xs text-muted-foreground mt-0.5">{s.sub}</div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ─── Two Verticals Intro ─── */}
      <section id="verticals" className="py-20 sm:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}
            className="text-center mb-16"
          >
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold mb-5">Ikki yo'nalish — bitta platforma</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
              Restoran yoki do'kon — qaysi biznesingiz bo'lsa ham, resca.uz sizga mos yechim taqdim etadi.
              Hatto ikkala yo'nalishni bir vaqtda boshqarish mumkin.
            </p>
          </motion.div>

          <div className="grid md:grid-cols-2 gap-8">
            {/* HoReCa Big Card */}
            <motion.div
              initial="hidden" whileInView="visible" viewport={{ once: true }} custom={1} variants={fadeUp}
              className="group relative rounded-3xl border-2 border-[#E0714F]/20 hover:border-[#E0714F]/50 bg-gradient-to-br from-[#E0714F]/5 via-transparent to-transparent p-8 sm:p-10 transition-all duration-500 hover:shadow-2xl hover:shadow-[#E0714F]/10"
            >
              <div className="absolute top-6 right-6">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0714F]/10 text-[#E0714F] text-xs font-semibold tracking-wide uppercase">
                  HoReCa
                </span>
              </div>
              <div className="text-4xl mb-5">🍽️</div>
              <h3 className="text-2xl font-bold mb-3">Restoran & Kafe</h3>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                POS terminal, menyu boshqaruvi, stollar xaritasi, ofitsiant paneli, qarz daftar va hisobotlar —
                restoran biznesini to'liq avtomatlashtirilgan holda boshqaring.
              </p>
              <div className="space-y-2.5 mb-6">
                {["POS Terminal — buyurtma va to'lov", "Menyu va kategoriya boshqaruvi", "Zal xaritasi va stol holati", "Qarz daftar va mijozlar bazasi", "Kunlik / oylik hisobotlar"].map((item) => (
                  <div key={item} className="flex items-center gap-2.5 text-sm">
                    <CheckIcon className="w-4 h-4 text-[#E0714F] shrink-0" />
                    <span className="text-muted-foreground">{item}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {["POS", "Menyu", "Stollar", "Qarz", "Hisobot", "Xodimlar"].map((tag) => (
                  <span key={tag} className="px-2.5 py-1 rounded-full bg-[#E0714F]/10 text-[#E0714F] text-xs font-medium border border-[#E0714F]/20">{tag}</span>
                ))}
              </div>
            </motion.div>

            {/* Retail Big Card */}
            <motion.div
              initial="hidden" whileInView="visible" viewport={{ once: true }} custom={2} variants={fadeUp}
              className="group relative rounded-3xl border-2 border-emerald-500/20 hover:border-emerald-500/50 bg-gradient-to-br from-emerald-500/5 via-transparent to-transparent p-8 sm:p-10 transition-all duration-500 hover:shadow-2xl hover:shadow-emerald-500/10"
            >
              <div className="absolute top-6 right-6">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-500 text-xs font-semibold tracking-wide uppercase">
                  Retail
                </span>
              </div>
              <div className="text-4xl mb-5">🛒</div>
              <h3 className="text-2xl font-bold mb-3">Supermarket & Do'kon</h3>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                Barcode skanerlash, ombor nazorati, ta'minotchi boshqaruvi, narx tarixi va kassa POS —
                do'kon biznesini zamonaviy tarzda boshqaring.
              </p>
              <div className="space-y-2.5 mb-6">
                {["Barcode skanerlash — tezkor sotuv", "Ombor nazorati va minimum stock", "Ta'minotchilar va buyurtmalar", "Narx tarixi va taqqoslash", "Sotuv va foyda hisobotlari"].map((item) => (
                  <div key={item} className="flex items-center gap-2.5 text-sm">
                    <CheckIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="text-muted-foreground">{item}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {["Barcode", "Ombor", "Ta'minotchi", "Narx tarixi", "Kassa", "Hisobot"].map((tag) => (
                  <span key={tag} className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500 text-xs font-medium border border-emerald-500/20">{tag}</span>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ─── HoReCa Features Full ─── */}
      <section id="horeca" className="py-20 sm:py-24 bg-gradient-to-b from-[#E0714F]/[0.03] via-transparent to-transparent border-t border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="mb-14">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center text-lg">🍽️</div>
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold">Restoran & Kafe imkoniyatlari</h2>
                <p className="text-muted-foreground text-sm">HoReCa yo'nalishi uchun barcha vositalar</p>
              </div>
            </div>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {horecaFeatures.map((f, i) => (
              <motion.div
                key={f.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                custom={i}
                variants={fadeUp}
                onMouseEnter={() => setHoveredFeature(`h-${f.title}`)}
                onMouseLeave={() => setHoveredFeature(null)}
                className={`relative p-6 rounded-2xl bg-card border transition-all duration-300 cursor-default ${
                  hoveredFeature === `h-${f.title}` ? "border-[#E0714F]/50 shadow-lg shadow-[#E0714F]/5 -translate-y-1" : "border-border"
                }`}
              >
                <div className="text-2xl mb-3">{f.icon}</div>
                <h3 className="font-semibold text-base mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>

          {/* HoReCa POS Detailed */}
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}
            className="mt-14 grid lg:grid-cols-2 gap-10 items-center"
          >
            <div>
              <h3 className="text-xl sm:text-2xl font-bold mb-4">Tezkor va qulay savdo tizimi</h3>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                Zamonaviy POS terminal orqali har bir buyurtmani sekundlar ichida qayta ishlang.
                Xodimlaringiz kamroq vaqt sarflaydi — mijozlaringiz esa tezroq xizmat oladi.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {["Naqd va qarzga sotish", "Stol bo'yicha buyurtma", "Avtomatik chek chiqarish", "Ofitsiant paneli", "Qarz to'lash va kuzatish", "Kunlik hisobot"].map((item) => (
                  <div key={item} className="flex items-center gap-2 text-sm">
                    <CheckIcon className="w-3.5 h-3.5 text-[#E0714F] shrink-0" />
                    <span className="text-muted-foreground">{item}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-card border border-border rounded-2xl p-6">
              <div className="flex items-center justify-between pb-3 border-b border-border mb-3">
                <span className="font-semibold text-sm">Buyurtma #48 — 3-stol</span>
                <span className="text-xs bg-green-600/15 text-green-400 px-2.5 py-0.5 rounded-full">Faol</span>
              </div>
              {[
                { name: "Lag'mon (katta)", qty: 2, price: "28 000" },
                { name: "Manti (8 dona)", qty: 1, price: "24 000" },
                { name: "Choy (qora)", qty: 2, price: "6 000" },
                { name: "Non", qty: 3, price: "6 000" },
              ].map((item) => (
                <div key={item.name} className="flex items-center justify-between text-sm py-2 border-b border-border/30 last:border-0">
                  <span className="text-muted-foreground">{item.name} x{item.qty}</span>
                  <span className="font-medium">{item.price} so'm</span>
                </div>
              ))}
              <div className="flex items-center justify-between font-bold mt-3 pt-3 border-t border-border text-base">
                <span>Jami</span>
                <span className="text-[#E0714F]">64 000 so'm</span>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <div className="py-2.5 rounded-xl bg-green-600/10 text-green-400 text-center text-xs font-semibold border border-green-500/20">Naqd to'lov</div>
                <div className="py-2.5 rounded-xl bg-orange-600/10 text-orange-400 text-center text-xs font-semibold border border-orange-500/20">Qarzga yozish</div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Retail Features Full ─── */}
      <section id="retail" className="py-20 sm:py-24 bg-gradient-to-b from-emerald-500/[0.03] via-transparent to-transparent border-t border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="mb-14">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center text-lg">🛒</div>
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold">Supermarket & Do'kon imkoniyatlari</h2>
                <p className="text-muted-foreground text-sm">Retail yo'nalishi uchun barcha vositalar</p>
              </div>
            </div>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {retailFeatures.map((f, i) => (
              <motion.div
                key={f.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                custom={i}
                variants={fadeUp}
                onMouseEnter={() => setHoveredFeature(`r-${f.title}`)}
                onMouseLeave={() => setHoveredFeature(null)}
                className={`relative p-6 rounded-2xl bg-card border transition-all duration-300 cursor-default ${
                  hoveredFeature === `r-${f.title}` ? "border-emerald-500/50 shadow-lg shadow-emerald-500/5 -translate-y-1" : "border-border"
                }`}
              >
                <div className="text-2xl mb-3">{f.icon}</div>
                <h3 className="font-semibold text-base mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>

          {/* Retail POS Detailed */}
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}
            className="mt-14 grid lg:grid-cols-2 gap-10 items-center"
          >
            <div className="order-2 lg:order-1 bg-card border border-border rounded-2xl p-6">
              <div className="flex items-center justify-between pb-3 border-b border-border mb-3">
                <span className="font-semibold text-sm">Kassa #1 — Sotuv</span>
                <span className="text-xs bg-emerald-600/15 text-emerald-400 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Skanerlash
                </span>
              </div>
              {[
                { name: "Coca-Cola 1.5L", code: "4890008100234", price: "12 000" },
                { name: "Oltin non", code: "4780012300567", price: "5 000" },
                { name: "Tuxum (10 dona)", code: "4780098700891", price: "17 000" },
                { name: "Sut 1L (Lactel)", code: "4820005120032", price: "14 000" },
              ].map((item) => (
                <div key={item.name} className="flex items-center justify-between text-sm py-2 border-b border-border/30 last:border-0">
                  <div>
                    <div className="text-foreground">{item.name}</div>
                    <div className="text-xs text-muted-foreground/60 font-mono">{item.code}</div>
                  </div>
                  <span className="font-medium">{item.price} so'm</span>
                </div>
              ))}
              <div className="flex items-center justify-between font-bold mt-3 pt-3 border-t border-border text-base">
                <span>Jami (4 dona)</span>
                <span className="text-emerald-500">48 000 so'm</span>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3">
                <div className="py-2.5 rounded-xl bg-emerald-600/10 text-emerald-400 text-center text-xs font-semibold border border-emerald-500/20">Naqd</div>
                <div className="py-2.5 rounded-xl bg-blue-600/10 text-blue-400 text-center text-xs font-semibold border border-blue-500/20">Karta</div>
                <div className="py-2.5 rounded-xl bg-orange-600/10 text-orange-400 text-center text-xs font-semibold border border-orange-500/20">Qarzga</div>
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <h3 className="text-xl sm:text-2xl font-bold mb-4">Barcode bilan tezkor kassa tizimi</h3>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                Barcode skanerlash bilan mahsulotlarni bir zumda topib, kassada sotib yuboring.
                Ombor avtomatik yangilanadi, narx tarixi saqlanadi.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {["Barcode skanerlash", "Ombor yangilanishi", "Chegirma va aksiya", "Naqd / karta / qarz", "Smena hisoboti", "Chek chop etish"].map((item) => (
                  <div key={item} className="flex items-center gap-2 text-sm">
                    <CheckIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="text-muted-foreground">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── ALL Roles ─── */}
      <section id="roles" className="py-20 sm:py-28 border-t border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold mb-5">Har bir xodim uchun o'z paneli</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
              Har bir rolning o'z vazifalari va imkoniyatlari bor — ortiqcha funksiyalarsiz, faqat kerakli vositalar.
            </p>
          </motion.div>

          {/* HoReCa Roles */}
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={1} variants={fadeUp} className="mb-12">
            <div className="flex items-center gap-2 mb-6">
              <span className="w-3 h-3 rounded-full bg-[#E0714F]" />
              <h3 className="text-lg font-bold text-foreground">Restoran & Kafe rollari</h3>
              <span className="text-xs text-muted-foreground ml-1">({horecaRoles.length} ta rol)</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {horecaRoles.map((role, i) => (
                <motion.div
                  key={role.title}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true }}
                  custom={i}
                  variants={fadeUp}
                  className="group p-5 rounded-2xl bg-card border border-border hover:border-opacity-50 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
                  style={{ ["--hover-color" as any]: role.color }}
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 text-lg font-bold transition-transform group-hover:scale-110"
                    style={{ background: `${role.color}15`, color: role.color }}
                  >
                    {role.title.charAt(0)}
                  </div>
                  <h4 className="font-semibold text-sm mb-1">{role.title}</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">{role.desc}</p>
                </motion.div>
              ))}
            </div>
          </motion.div>

          {/* Retail Roles */}
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={2} variants={fadeUp}>
            <div className="flex items-center gap-2 mb-6">
              <span className="w-3 h-3 rounded-full bg-emerald-500" />
              <h3 className="text-lg font-bold text-foreground">Supermarket & Do'kon rollari</h3>
              <span className="text-xs text-muted-foreground ml-1">({retailRoles.length} ta rol)</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {retailRoles.map((role, i) => (
                <motion.div
                  key={role.title}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true }}
                  custom={i}
                  variants={fadeUp}
                  className="group p-5 rounded-2xl bg-card border border-border hover:border-opacity-50 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 text-lg font-bold transition-transform group-hover:scale-110"
                    style={{ background: `${role.color}15`, color: role.color }}
                  >
                    {role.title.charAt(0)}
                  </div>
                  <h4 className="font-semibold text-sm mb-1">{role.title}</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">{role.desc}</p>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── How it works ─── */}
      <section className="py-20 sm:py-24 bg-card/30 border-y border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp} className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">Qanday ishlaydi?</h2>
            <p className="text-muted-foreground max-w-xl mx-auto">Uch oddiy qadamda biznesingizni raqamlashtiring.</p>
          </motion.div>
          <div className="grid sm:grid-cols-3 gap-8 max-w-4xl mx-auto">
            {[
              { num: "01", title: "Ro'yxatdan o'ting", desc: "Yo'nalishni tanlang — restoran yoki do'kon — va korxonangizni yarating.", emoji: "📝" },
              { num: "02", title: "Sozlang", desc: "Mahsulotlar, hodimlar va sozlamalarni kiriting. Tizim tayyorlanadi.", emoji: "⚙️" },
              { num: "03", title: "Ishlang", desc: "POS terminal orqali sotishni boshlang. Hisobotlar avtomatik shakllanadi.", emoji: "🚀" },
            ].map((step, i) => (
              <motion.div
                key={step.num}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                custom={i + 1}
                variants={fadeUp}
                className="relative text-center group"
              >
                {i < 2 && (
                  <div className="hidden sm:block absolute top-8 left-1/2 w-full h-px bg-gradient-to-r from-border to-transparent" />
                )}
                <div className="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#E0714F]/10 to-emerald-500/10 border border-border text-2xl mb-5 group-hover:scale-110 transition-transform">
                  {step.emoji}
                </div>
                <h3 className="font-semibold text-base mb-2">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── CTA ─── */}
      <section className="py-20 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} custom={0} variants={fadeUp}
            className="relative rounded-3xl overflow-hidden p-10 sm:p-16 text-center bg-gradient-to-br from-[#E0714F]/10 via-amber-500/5 to-emerald-500/10 border border-border"
          >
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute top-0 right-0 w-72 h-72 rounded-full blur-3xl bg-[#E0714F]/8" />
              <div className="absolute bottom-0 left-0 w-56 h-56 rounded-full blur-3xl bg-emerald-500/8" />
            </div>
            <div className="relative">
              <h2 className="text-3xl sm:text-4xl font-bold mb-4">Hoziroq boshlang</h2>
              <p className="text-muted-foreground max-w-lg mx-auto mb-8 text-lg">
                Restoran yoki do'kon — qaysi yo'nalish bo'lmasin, resca.uz bilan biznesingizni zamonaviy boshqaring.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  onClick={() => setLocation("/login")}
                  className="px-8 py-3.5 bg-gradient-to-r from-[#E0714F] to-emerald-600 text-white font-medium rounded-xl transition-all text-sm hover:shadow-xl shadow-lg"
                >
                  Bepul sinab ko'rish
                </button>
                <a
                  href="tel:+998999649695"
                  className="px-8 py-3.5 bg-card hover:bg-card/80 border border-border text-foreground font-medium rounded-xl transition-colors text-sm"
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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <img src="/favicon.png" alt="resca.uz" className="w-11 h-11 rounded-xl object-cover" />
              <span className="font-bold text-lg text-foreground">resca.uz</span>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Restoran, kafe va supermarket biznesini raqamlashtirish uchun zamonaviy CRM va POS tizimi.
            </p>
          </div>

          <div>
            <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E0714F]" /> Restoran & Kafe
            </h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {["POS Terminal", "Menyu boshqaruvi", "Zal va stollar", "Qarz daftar", "Hisobotlar"].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Supermarket & Do'kon
            </h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {["Barcode skanerlash", "Ombor boshqaruvi", "Ta'minotchilar", "Narx tarixi", "Kassa POS"].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm mb-4">Aloqa</h4>
            <div className="space-y-3">
              <a href="tel:+998999649695" className="flex items-center gap-3 p-3 rounded-xl bg-[#E0714F]/5 border border-[#E0714F]/10 hover:bg-[#E0714F]/10 transition-all group">
                <div className="w-9 h-9 rounded-lg bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Telefon</p>
                  <p className="text-sm font-medium text-foreground">+998 99 964 96 95</p>
                </div>
              </a>
              <a href="mailto:webtexnogroup@gmail.com" className="flex items-center gap-3 p-3 rounded-xl bg-purple-600/5 border border-purple-500/10 hover:bg-purple-600/10 transition-all group">
                <div className="w-9 h-9 rounded-lg bg-purple-600/10 text-purple-400 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Email</p>
                  <p className="text-sm font-medium text-foreground">webtexnogroup@gmail.com</p>
                </div>
              </a>
            </div>
          </div>
        </div>

        <div className="border-t border-border/50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>&copy; 2026 resca.uz. Barcha huquqlar himoyalangan.</span>
            <div className="flex items-center gap-4">
              <span>O'zbek tilida</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span className="text-[#E0714F]">Restoran</span>
              <span>+</span>
              <span className="text-emerald-500">Do'kon</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span>v2.0</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

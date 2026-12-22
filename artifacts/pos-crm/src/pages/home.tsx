import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";

type Vertical = "horeca" | "retail";

const verticalMeta: Record<Vertical, { label: string; tagline: string; color: string; colorBg: string; colorBorder: string }> = {
  horeca: {
    label: "Restoran & Kafe",
    tagline: "Restoran, kafe va fast-food uchun",
    color: "text-[#E0714F]",
    colorBg: "bg-[#E0714F]",
    colorBorder: "border-[#E0714F]",
  },
  retail: {
    label: "Supermarket & Do'kon",
    tagline: "Supermarket va oziq-ovqat do'konlari uchun",
    color: "text-emerald-500",
    colorBg: "bg-emerald-500",
    colorBorder: "border-emerald-500",
  },
};

const horecaFeatures = [
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
    title: "POS Terminal",
    desc: "Buyurtmalarni qabul qilish, savat boshqaruvi, naqd va qarzga sotish — bir ekranda.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
    title: "Menyu Boshqaruvi",
    desc: "Menyu yaratish, narx va kategoriya bo'yicha tartib, rasm yuklash va mavjudlik holati.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    title: "Mijozlar Bazasi",
    desc: "Har bir mijozni ro'yxatdan o'tkazish, qidiruv va qarz holati tarixini kuzatish.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
      </svg>
    ),
    title: "Zal va Stollar",
    desc: "Restoran zali xaritasi, stollar holati, ofitsiantlar uchun real-vaqtli panel.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
      </svg>
    ),
    title: "Qarz Daftar",
    desc: "Qarzga bergan buyurtmalarni kuzatish, qisman yoki to'liq to'lash imkoniyati.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    title: "Hisobot va Tahlil",
    desc: "Kunlik daromad, eng ko'p sotilgan mahsulotlar va batafsil statistika.",
  },
];

const retailFeatures = [
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
      </svg>
    ),
    title: "Barcode Skanerlash",
    desc: "Shtrix-kod bilan mahsulotni tezkor topish, kassada skanerlash va sotuv.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
    title: "Ombor Boshqaruvi",
    desc: "Tovar qoldiq nazorati, minimum stock ogohlantirish, partiya kuzatuvi.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
      </svg>
    ),
    title: "Ta'minotchilar",
    desc: "Ta'minotchilar bazasi, buyurtmalar yaratish va yetkazib berish kuzatuvi.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
      </svg>
    ),
    title: "Narx Tarixi",
    desc: "Har bir mahsulotning narx o'zgarishi, xarid va sotuv taqqoslash grafigi.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
    title: "Kassa POS",
    desc: "Tezkor sotuv terminali — barcode skanerlash, chegirma va to'lov qabul qilish.",
  },
  {
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    title: "Hisobot va Tahlil",
    desc: "Sotuv, foyda, ombor qoldiq va xarajat hisobotlari bir joyda.",
  },
];

const horecaRoles = [
  { title: "Egasi / Admin", desc: "Barcha filiallarni boshqarish, hisobotlar, hodimlar nazorati", icon: "building" },
  { title: "Kassir", desc: "POS terminalda buyurtma qabul qilish va to'lov olish", icon: "terminal" },
  { title: "Ofitsiant", desc: "Stol va zal bo'yicha buyurtmalarni tezkor boshqarish", icon: "user" },
  { title: "Oshpaz", desc: "Oshxonaga kelgan buyurtmalarni ko'rish va bajarish", icon: "fire" },
  { title: "Dastavkachi", desc: "Yetkazib berish buyurtmalarini olish va kuzatish", icon: "truck" },
];

const retailRoles = [
  { title: "Do'kon Admin", desc: "Do'kon boshqaruvi, hodimlar, hisobotlar va sozlamalar", icon: "building" },
  { title: "Kassir", desc: "Barcode skanerlash, tezkor sotuv va to'lov qabul qilish", icon: "terminal" },
  { title: "Ombor Mudiri", desc: "Tovar qoldiq nazorati, ta'minotchi buyurtmalari", icon: "box" },
  { title: "Dastavkachi", desc: "Tovar yetkazib berish va qabul qilish", icon: "truck" },
  { title: "Ishchi", desc: "Kundalik do'kon operatsiyalari va mahsulot joylashtirish", icon: "user" },
];

function RoleIcon({ type, className }: { type: string; className?: string }) {
  const c = className || "w-5 h-5";
  switch (type) {
    case "building":
      return <svg className={c} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>;
    case "terminal":
      return <svg className={c} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>;
    case "user":
      return <svg className={c} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>;
    case "fire":
      return <svg className={c} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9.879 16.121A3 3 0 1012.015 11L11 14H9c0 .768.293 1.536.879 2.121z" /></svg>;
    case "truck":
      return <svg className={c} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" /></svg>;
    case "box":
      return <svg className={c} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>;
    default:
      return <svg className={c} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>;
  }
}

const stats = [
  { value: "2x", label: "Tezroq xizmat" },
  { value: "100%", label: "O'zbek tilida" },
  { value: "24/7", label: "Uzluksiz ishlash" },
  { value: "2", label: "Yo'nalish" },
];

export default function Home() {
  useEffect(() => { document.title = "resca.uz — Restoran, Kafe va Supermarket uchun CRM va POS tizimi"; }, []);
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  const [activeVertical, setActiveVertical] = useState<Vertical>("horeca");
  const heroRef = useRef<HTMLDivElement>(null);

  const handleGoToDashboard = () => {
    const role = user?.role;
    if (role === "owner") setLocation("/owner/dashboard");
    else if (role === "admin") setLocation("/admin/dashboard");
    else if (role === "shop_admin") setLocation("/retail/dashboard");
    else if (role === "waiter") setLocation("/waiter/tables");
    else setLocation("/login");
  };

  const v = verticalMeta[activeVertical];
  const features = activeVertical === "horeca" ? horecaFeatures : retailFeatures;
  const roles = activeVertical === "horeca" ? horecaRoles : retailRoles;
  const accentColor = activeVertical === "horeca" ? "#E0714F" : "#10b981";
  const accentColorLight = activeVertical === "horeca" ? "#E0714F" : "#34d399";

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ─── Navbar ─── */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-zinc-100/90 dark:bg-zinc-900/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.png" alt="resca.uz" className="w-10 h-10 rounded-lg object-cover" />
            <span className="font-semibold text-lg tracking-tight">resca.uz</span>
          </div>
          <nav className="hidden sm:flex items-center gap-1">
            <a href="#features" className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg">
              Imkoniyatlar
            </a>
            <a href="#verticals" className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg">
              Yo'nalishlar
            </a>
            <a href="#roles" className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg">
              Rollar
            </a>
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
      <section ref={heroRef} className="relative overflow-hidden py-20 sm:py-28">
        <div className="absolute inset-0 pointer-events-none">
          <motion.div
            key={activeVertical}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6 }}
            className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[500px] rounded-full blur-3xl"
            style={{ background: `${accentColor}10` }}
          />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 text-center">
          {/* Vertical Switcher */}
          <div className="inline-flex items-center p-1 rounded-full bg-card border border-border mb-8">
            {(["horeca", "retail"] as Vertical[]).map((vt) => (
              <button
                key={vt}
                onClick={() => setActiveVertical(vt)}
                className={`relative px-5 py-2 text-sm font-medium rounded-full transition-all duration-300 ${
                  activeVertical === vt
                    ? "text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {activeVertical === vt && (
                  <motion.div
                    layoutId="heroTab"
                    className="absolute inset-0 rounded-full"
                    style={{ background: vt === "horeca" ? "#E0714F" : "#10b981" }}
                    transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
                  />
                )}
                <span className="relative z-10">{verticalMeta[vt].label}</span>
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeVertical}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.35 }}
            >
              <div
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium mb-6 border"
                style={{ background: `${accentColor}15`, borderColor: `${accentColor}30`, color: accentColorLight }}
              >
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: accentColorLight }} />
                {v.tagline}
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-tight mb-6">
                Biznesingizni{" "}
                <span style={{ color: accentColorLight }}>
                  {activeVertical === "horeca" ? "tartibli" : "samarali"}
                </span>
                <br />boshqaring
              </h1>
              <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto mb-10 leading-relaxed">
                {activeVertical === "horeca"
                  ? "resca.uz — restoran va kafe uchun to'liq CRM va POS tizimi. Buyurtmalar, mahsulotlar, mijozlar va qarzlarni bitta joydan boshqaring."
                  : "resca.uz — supermarket va do'konlar uchun to'liq CRM va POS tizimi. Tovar boshqaruvi, ombor nazorati, ta'minotchilar va kassani bitta joydan boshqaring."}
              </p>
            </motion.div>
          </AnimatePresence>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={isAuthenticated ? handleGoToDashboard : () => setLocation("/login")}
              className="w-full sm:w-auto px-8 py-3 text-white font-medium rounded-xl transition-all text-sm hover:shadow-lg"
              style={{ background: accentColor }}
            >
              {isAuthenticated ? "Panelga o'tish" : "Bepul boshlash"}
            </button>
            <a
              href="#features"
              className="w-full sm:w-auto px-8 py-3 bg-white/5 hover:bg-white/10 border border-border text-foreground font-medium rounded-xl transition-colors text-sm text-center"
            >
              Imkoniyatlarni ko'rish
            </a>
          </div>
        </div>
      </section>

      {/* ─── Stats ─── */}
      <section className="py-12 border-y border-border/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-2 sm:grid-cols-4 gap-8">
          {stats.map((s) => (
            <div key={s.label} className="text-center">
              <div className="text-3xl sm:text-4xl font-bold mb-1" style={{ color: accentColorLight }}>{s.value}</div>
              <div className="text-sm text-muted-foreground">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ─── Verticals Overview ─── */}
      <section id="verticals" className="py-20 sm:py-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">Ikki yo'nalish — bitta platforma</h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              Restoran yoki do'kon — qaysi biznesingiz bo'lsa ham, resca.uz sizga mos yechim taqdim etadi.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* HoReCa Card */}
            <motion.div
              whileHover={{ y: -4 }}
              className={`relative p-8 rounded-2xl border-2 transition-all duration-300 cursor-pointer overflow-hidden ${
                activeVertical === "horeca"
                  ? "border-[#E0714F]/60 bg-[#E0714F]/5"
                  : "border-border hover:border-[#E0714F]/30 bg-card"
              }`}
              onClick={() => setActiveVertical("horeca")}
            >
              {activeVertical === "horeca" && (
                <div className="absolute top-4 right-4">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E0714F]/15 text-[#E0714F] text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E0714F] animate-pulse" />
                    Faol
                  </span>
                </div>
              )}
              <div className="w-14 h-14 rounded-2xl bg-[#E0714F]/10 text-[#E0714F] flex items-center justify-center mb-5">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h3 className="text-xl font-bold mb-2">Restoran & Kafe</h3>
              <p className="text-muted-foreground text-sm mb-5 leading-relaxed">
                POS terminal, menyu boshqaruvi, stollar xaritasi, ofitsiant paneli, qarz daftar va hisobotlar.
              </p>
              <div className="flex flex-wrap gap-2">
                {["POS Terminal", "Menyu", "Stollar", "Qarz daftar", "Hisobot"].map((tag) => (
                  <span key={tag} className="px-2.5 py-1 rounded-lg bg-[#E0714F]/10 text-[#E0714F] text-xs font-medium">{tag}</span>
                ))}
              </div>
            </motion.div>

            {/* Retail Card */}
            <motion.div
              whileHover={{ y: -4 }}
              className={`relative p-8 rounded-2xl border-2 transition-all duration-300 cursor-pointer overflow-hidden ${
                activeVertical === "retail"
                  ? "border-emerald-500/60 bg-emerald-500/5"
                  : "border-border hover:border-emerald-500/30 bg-card"
              }`}
              onClick={() => setActiveVertical("retail")}
            >
              {activeVertical === "retail" && (
                <div className="absolute top-4 right-4">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Faol
                  </span>
                </div>
              )}
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mb-5">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 100 4 2 2 0 000-4z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold mb-2">Supermarket & Do'kon</h3>
              <p className="text-muted-foreground text-sm mb-5 leading-relaxed">
                Barcode skanerlash, ombor nazorati, ta'minotchi boshqaruvi, narx tarixi va kassa POS.
              </p>
              <div className="flex flex-wrap gap-2">
                {["Barcode", "Ombor", "Ta'minotchi", "Narx tarixi", "Kassa"].map((tag) => (
                  <span key={tag} className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-500 text-xs font-medium">{tag}</span>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ─── Features ─── */}
      <section id="features" className="py-20 sm:py-24 bg-card/30 border-y border-border/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-14">
            <div className="inline-flex items-center p-1 rounded-full bg-card border border-border mb-6">
              {(["horeca", "retail"] as Vertical[]).map((vt) => (
                <button
                  key={vt}
                  onClick={() => setActiveVertical(vt)}
                  className={`relative px-4 py-1.5 text-xs font-medium rounded-full transition-all duration-300 ${
                    activeVertical === vt ? "text-white" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {activeVertical === vt && (
                    <motion.div
                      layoutId="featureTab"
                      className="absolute inset-0 rounded-full"
                      style={{ background: vt === "horeca" ? "#E0714F" : "#10b981" }}
                      transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
                    />
                  )}
                  <span className="relative z-10">{verticalMeta[vt].label}</span>
                </button>
              ))}
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              {activeVertical === "horeca" ? "Restoran uchun vositalar" : "Do'kon uchun vositalar"}
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              {activeVertical === "horeca"
                ? "Restoranlar va kafeni samarali boshqarish uchun zarur funksiyalar."
                : "Supermarket va do'konlarni boshqarish uchun zarur funksiyalar."}
            </p>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeVertical}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
              className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5"
            >
              {features.map((f) => (
                <div
                  key={f.title}
                  className="group p-6 rounded-2xl bg-card border border-border hover:border-opacity-40 transition-all duration-200"
                  style={{ ["--hover-border" as any]: accentColor }}
                >
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center mb-4 transition-colors"
                    style={{ background: `${accentColor}15`, color: accentColorLight }}
                  >
                    {f.icon}
                  </div>
                  <h3 className="font-semibold text-base mb-2">{f.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                </div>
              ))}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* ─── POS Comparison ─── */}
      <section className="py-20 sm:py-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeVertical}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={{ duration: 0.3 }}
                >
                  <div
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium mb-6 border"
                    style={{ background: `${accentColor}15`, borderColor: `${accentColor}30`, color: accentColorLight }}
                  >
                    {activeVertical === "horeca" ? "Restoran POS" : "Do'kon POS"}
                  </div>
                  <h2 className="text-3xl sm:text-4xl font-bold mb-5 leading-tight">
                    {activeVertical === "horeca" ? (
                      <>Tezkor va qulay<br />savdo tizimi</>
                    ) : (
                      <>Barcode bilan<br />tezkor kassir tizimi</>
                    )}
                  </h2>
                  <p className="text-muted-foreground mb-8 leading-relaxed">
                    {activeVertical === "horeca"
                      ? "Zamonaviy POS terminal orqali har bir buyurtmani sekundlar ichida qayta ishlang. Xodimlaringiz kamroq vaqt sarflaydi — mijozlaringiz esa tezroq xizmat oladi."
                      : "Barcode skanerlash bilan mahsulotlarni bir zumda topib, kassada sotib yuboring. Ombor avtomatik yangilanadi, narx tarixi saqlanadi."}
                  </p>
                  <ul className="space-y-3">
                    {(activeVertical === "horeca"
                      ? [
                          "Naqd va qarzga sotish imkoniyati",
                          "Zal va stol bo'yicha buyurtma boshqaruvi",
                          "Avtomatik chek va hisob-faktura",
                          "Ofitsiantlar uchun alohida panel",
                          "Qarz to'lash va kuzatib borish",
                          "Kunlik daromad hisoboti",
                        ]
                      : [
                          "Shtrix-kod skanerlash bilan tezkor sotuv",
                          "Ombor qoldiq avtomatik yangilanishi",
                          "Chegirma va aksiya qo'llash",
                          "Naqd, karta va aralash to'lov",
                          "Kassir almashtirish va smena hisoboti",
                          "Chek chop etish va email yuborish",
                        ]
                    ).map((item) => (
                      <li key={item} className="flex items-center gap-3 text-sm">
                        <svg className="w-4 h-4 shrink-0" style={{ color: accentColorLight }} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                        <span className="text-muted-foreground">{item}</span>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* POS Demo Card */}
            <div className="relative">
              <div className="absolute inset-0 rounded-3xl blur-2xl" style={{ background: `${accentColor}08` }} />
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeVertical}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.3 }}
                  className="relative bg-card border border-border rounded-2xl p-6 space-y-3"
                >
                  {activeVertical === "horeca" ? (
                    <>
                      <div className="flex items-center justify-between pb-3 border-b border-border">
                        <span className="font-semibold text-sm">Buyurtma #24</span>
                        <span className="text-xs bg-green-600/15 text-green-400 px-2 py-0.5 rounded-full">Faol</span>
                      </div>
                      {[
                        { name: "Lag'mon", qty: 2, price: "28 000" },
                        { name: "Choy (limon)", qty: 3, price: "9 000" },
                        { name: "Non", qty: 2, price: "4 000" },
                      ].map((item) => (
                        <div key={item.name} className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{item.name} x {item.qty}</span>
                          <span>{item.price} so'm</span>
                        </div>
                      ))}
                      <div className="pt-3 border-t border-border flex items-center justify-between font-semibold">
                        <span>Jami</span>
                        <span className="text-[#E0714F]">41 000 so'm</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="py-2 rounded-xl bg-green-600/10 text-green-400 text-center text-xs font-medium border border-green-500/20">Naqd</div>
                        <div className="py-2 rounded-xl bg-orange-600/10 text-orange-400 text-center text-xs font-medium border border-orange-500/20">Qarzga</div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between pb-3 border-b border-border">
                        <span className="font-semibold text-sm">Kassa #1 — Sotuv</span>
                        <span className="text-xs bg-emerald-600/15 text-emerald-400 px-2 py-0.5 rounded-full">Skanerlash</span>
                      </div>
                      {[
                        { name: "Coca-Cola 1.5L", barcode: "4890008100...", price: "12 000" },
                        { name: "Oltin non", barcode: "4780012300...", price: "5 000" },
                        { name: "Tuxum (10 dona)", barcode: "4780098700...", price: "17 000" },
                      ].map((item) => (
                        <div key={item.name} className="flex items-center justify-between text-sm">
                          <div>
                            <div className="text-foreground">{item.name}</div>
                            <div className="text-xs text-muted-foreground font-mono">{item.barcode}</div>
                          </div>
                          <span>{item.price}</span>
                        </div>
                      ))}
                      <div className="pt-3 border-t border-border flex items-center justify-between font-semibold">
                        <span>Jami (3 dona)</span>
                        <span className="text-emerald-500">34 000 so'm</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div className="py-2 rounded-xl bg-emerald-600/10 text-emerald-400 text-center text-xs font-medium border border-emerald-500/20">Naqd</div>
                        <div className="py-2 rounded-xl bg-blue-600/10 text-blue-400 text-center text-xs font-medium border border-blue-500/20">Karta</div>
                        <div className="py-2 rounded-xl bg-orange-600/10 text-orange-400 text-center text-xs font-medium border border-orange-500/20">Qarzga</div>
                      </div>
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Roles ─── */}
      <section id="roles" className="py-20 sm:py-24 border-t border-border/50 bg-gradient-to-b from-transparent via-card/30 to-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-14">
            <div className="inline-flex items-center p-1 rounded-full bg-card border border-border mb-6">
              {(["horeca", "retail"] as Vertical[]).map((vt) => (
                <button
                  key={vt}
                  onClick={() => setActiveVertical(vt)}
                  className={`relative px-4 py-1.5 text-xs font-medium rounded-full transition-all duration-300 ${
                    activeVertical === vt ? "text-white" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {activeVertical === vt && (
                    <motion.div
                      layoutId="roleTab"
                      className="absolute inset-0 rounded-full"
                      style={{ background: vt === "horeca" ? "#E0714F" : "#10b981" }}
                      transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
                    />
                  )}
                  <span className="relative z-10">{verticalMeta[vt].label}</span>
                </button>
              ))}
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">Har bir rol uchun yechim</h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              {activeVertical === "horeca"
                ? "Restoran jamoasining har bir a'zosi uchun maxsus panel va imkoniyatlar."
                : "Do'kon xodimlarining har biri uchun o'z vazifalari bo'yicha panel."}
            </p>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeVertical}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
              className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5"
            >
              {roles.map((role, i) => (
                <motion.div
                  key={role.title}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.08 }}
                  className="group p-5 rounded-2xl bg-card border border-border hover:border-opacity-40 transition-all duration-200"
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-all group-hover:scale-110"
                    style={{ background: `${accentColor}15`, color: accentColorLight }}
                  >
                    <RoleIcon type={role.icon} />
                  </div>
                  <h3 className="font-semibold text-sm mb-1">{role.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{role.desc}</p>
                </motion.div>
              ))}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* ─── How it works ─── */}
      <section className="py-20 sm:py-24 bg-card/30 border-y border-border/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">Qanday ishlaydi?</h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              Uch oddiy qadamda biznesingizni raqamlashtiring.
            </p>
          </div>
          <div className="grid sm:grid-cols-3 gap-8">
            {[
              { num: "01", title: "Ro'yxatdan o'ting", desc: "Yo'nalishingizni tanlang — restoran yoki do'kon — va korxonangizni yarating." },
              { num: "02", title: "Sozlang", desc: "Mahsulotlar, hodimlar va sozlamalarni kiriting. Tizim tayyorlanadi." },
              { num: "03", title: "Ishlang", desc: "POS terminal orqali sotishni boshlang. Hisobotlar avtomatik shakllanadi." },
            ].map((step, i) => (
              <div key={step.num} className="relative text-center">
                {i < 2 && (
                  <div className="hidden sm:block absolute top-7 left-1/2 w-full h-px bg-border" />
                )}
                <div
                  className="relative inline-flex items-center justify-center w-14 h-14 rounded-full border font-bold text-lg mb-5"
                  style={{ background: `${accentColor}15`, borderColor: `${accentColor}30`, color: accentColorLight }}
                >
                  {step.num}
                </div>
                <h3 className="font-semibold text-base mb-2">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── CTA ─── */}
      <section className="py-20 sm:py-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="relative rounded-3xl overflow-hidden p-10 sm:p-16 text-center" style={{ background: `linear-gradient(135deg, ${accentColor}15, ${accentColor}05)` }}>
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute top-0 right-0 w-64 h-64 rounded-full blur-3xl" style={{ background: `${accentColor}10` }} />
              <div className="absolute bottom-0 left-0 w-48 h-48 rounded-full blur-3xl" style={{ background: `${accentColor}08` }} />
            </div>
            <div className="relative">
              <h2 className="text-3xl sm:text-4xl font-bold mb-4">Hoziroq boshlang</h2>
              <p className="text-muted-foreground max-w-lg mx-auto mb-8">
                Restoran yoki do'kon — qaysi yo'nalish bo'lmasin, resca.uz bilan biznesingizni zamonaviy boshqaring.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  onClick={() => setLocation("/login")}
                  className="px-8 py-3 text-white font-medium rounded-xl transition-all text-sm hover:shadow-lg"
                  style={{ background: accentColor }}
                >
                  Bepul sinab ko'rish
                </button>
                <a
                  href="tel:+998999649695"
                  className="px-8 py-3 bg-white/5 hover:bg-white/10 border border-border text-foreground font-medium rounded-xl transition-colors text-sm"
                >
                  Bog'lanish: +998 99 964 96 95
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Footer ─── */}
      <footer className="border-t border-border/50 bg-zinc-50 dark:bg-zinc-900">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="lg:col-span-1">
            <div className="flex items-center gap-2.5 mb-4">
              <img src="/favicon.png" alt="resca.uz" className="w-11 h-11 rounded-xl object-cover" />
              <span className="font-bold text-lg text-foreground">resca.uz</span>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed mb-5">
              Restoran, kafe va supermarket biznesini raqamlashtirish uchun zamonaviy CRM va POS tizimi.
            </p>
          </div>

          <div>
            <h4 className="font-semibold text-foreground text-sm mb-4">Restoran & Kafe</h4>
            <ul className="space-y-2.5 text-sm text-muted-foreground">
              {["POS Terminal", "Menyu boshqaruvi", "Stollar xaritasi", "Qarz daftar", "Hisobot"].map((item) => (
                <li key={item} className="flex items-center gap-2 cursor-default">
                  <span className="w-1 h-1 rounded-full bg-[#E0714F] shrink-0" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-foreground text-sm mb-4">Supermarket & Do'kon</h4>
            <ul className="space-y-2.5 text-sm text-muted-foreground">
              {["Barcode skanerlash", "Ombor boshqaruvi", "Ta'minotchilar", "Narx tarixi", "Kassa POS"].map((item) => (
                <li key={item} className="flex items-center gap-2 cursor-default">
                  <span className="w-1 h-1 rounded-full bg-emerald-500 shrink-0" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-foreground text-sm mb-4">Aloqa</h4>
            <div className="space-y-3">
              <a
                href="tel:+998999649695"
                className="flex items-center gap-3 p-3 rounded-xl bg-[#E0714F]/5 border border-[#E0714F]/10 hover:bg-[#E0714F]/10 hover:border-[#E0714F]/30 transition-all group"
              >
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
              <a
                href="mailto:webtexnogroup@gmail.com"
                className="flex items-center gap-3 p-3 rounded-xl bg-purple-600/5 border border-purple-500/10 hover:bg-purple-600/10 hover:border-purple-500/30 transition-all group"
              >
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
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>&copy; 2026 resca.uz. Barcha huquqlar himoyalangan.</span>
            <div className="flex items-center gap-5">
              <span>O'zbek tilida</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span>Restoran & Do'kon uchun</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span style={{ color: accentColor }}>v2.0</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

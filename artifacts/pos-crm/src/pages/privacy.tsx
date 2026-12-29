import { useEffect } from "react";
import { EMAIL, PHONE, PHONE_TEXT, PublicFooter, PublicHeader } from "@/components/landing/public-shell";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { tr } from "@/lib/i18n";

// Google Play shu sahifaga havola qiladi. Yangi turdagi ma'lumot yoki tashqi xizmat qo'shilsa, matn va sana ham yangilanadi.
// "delete" bo'limining manzili (/privacy#delete) Play Console'dagi "ma'lumotni o'chirish" havolasi uchun.
const UPDATED = "27.12.2026";
const SECTIONS: { title: string; id: string; text: string[] }[] = [
  { title: tr("Bu siyosat nima haqida"), id: "", text: [
    tr("resca.uz sayti va Resca mobil ilovasi restoran, kafe va do'konlarga kassa, ombor, hodimlar va buyurtmalarni yuritishga yordam beradi. Xizmatni WebTexno Group taqdim etadi."),
    tr("Mijozlar va hodimlar haqidagi ma'lumotni tizimga korxonaning o'zi kiritadi va undan o'z ishi uchun foydalanadi. Biz uni korxona nomidan saqlaymiz."),
  ] },
  { title: tr("Qanday ma'lumot saqlanadi"), id: "", text: [
    tr("Hodimlar: ism, telefon raqam, lavozim, tanlangan til, korxona kiritgan bo'lsa ish haqi va tizimdagi ish amallari. Parol faqat shifrlangan (xesh) ko'rinishda saqlanadi."),
    tr("Mijozlar: ism, telefon raqam, manzil, buyurtmalar, bronlar, qarzlar va yetkazib berish uchun xaritada belgilangan joy."),
    tr("Telegram bot orqali murojaat qilganlar: Telegram raqami (ID), ismi, foydalanuvchi nomi, profil rasmi, tili va o'zi yuborgan telefon raqami."),
    tr("Korxona: nomi, manzili, telefoni, mahsulotlari va ularning rasmlari, savdo, xarajat va ombor yozuvlari, ta'minotchilari."),
    tr("Texnik ma'lumot: IP manzil (parolni taxmin qilishdan himoya va server jurnali uchun), bildirishnoma yoqilgan bo'lsa qurilmaning bildirishnoma kaliti va brauzer turi."),
  ] },
  { title: tr("Ilova so'raydigan ruxsatlar"), id: "", text: [
    tr("Kamera: shtrix-kod va QR-kodni o'qish hamda mahsulotni rasmga olish uchun. Serverga faqat siz saqlagan mahsulot rasmi yuboriladi."),
    tr("Rasmlar: faqat siz tanlagan rasm olinadi, galereyaning qolgan qismi o'qilmaydi."),
    tr("Bildirishnomalar: yangi buyurtma va ish xabarlari uchun. Ruxsatni telefon sozlamalarida istalgan payt o'chirish mumkin."),
    tr("Joylashuv: mobil ilova uni so'ramaydi. Saytda buyurtma berayotgan mijoz yetkazib berish joyini o'zi xohlasa yuboradi."),
  ] },
  { title: tr("Ma'lumotdan nima uchun foydalaniladi"), id: "", text: [
    tr("Hisobga kirish, savdo va buyurtmalarni bajarish, yetkazib berish, hisobotlar, bildirishnomalar va xavfsizlik uchun."),
    tr("Ma'lumotni sotmaymiz va reklama uchun ishlatmaymiz. Sayt va ilovada reklama hamda reklama kuzatuvchilari yo'q."),
  ] },
  { title: tr("Ma'lumot kimga beriladi"), id: "", text: [
    tr("Korxona ma'lumotini uning egasi va hodimlari o'z lavozimiga qarab ko'radi. Ta'minotchi faqat o'ziga tegishli do'kon va buyurtmalarni ko'radi. Xizmatni yurituvchi jamoa texnik yordam uchun kirishi mumkin."),
    tr("Telegram: korxona botni ulagan bo'lsa, buyurtma va ish xabarlari Telegram orqali yuboriladi."),
    tr("Google va brauzer ishlab chiqaruvchilari: bildirishnomalarni qurilmaga yetkazish uchun. Google shriftlari ochilganda ham brauzeringiz Google'ga murojaat qiladi."),
    tr("Google Gemini: korxona AI hisobotni so'raganda savdo va ombor raqamlari, mahsulot va ta'minotchi nomlari yuboriladi. Mijoz va hodimlarning ismi yoki telefoni yuborilmaydi."),
    tr("Xaritalar (OpenStreetMap, Esri, Google Maps): xarita ochilganda ko'rilayotgan joy shu xizmatlarga ma'lum bo'ladi. Shtrix-kod Open Food Facts bazasidan qidirilganda faqat kod yuboriladi."),
    tr("Qonun talab qilganda ma'lumot vakolatli davlat organiga berilishi mumkin."),
  ] },
  { title: tr("Saqlash va himoya"), id: "", text: [
    tr("resca.uz bilan aloqa shifrlangan (HTTPS) ulanish orqali amalga oshiriladi. Mobil ilova kirish kalitini telefonning himoyalangan xotirasida saqlaydi, sayt esa brauzer xotirasida."),
    tr("Ma'lumot korxona xizmatdan foydalanayotgan davrda saqlanadi. Bazaning kunlik zaxira nusxalari 30 kundan keyin o'chiriladi."),
  ] },
  { title: tr("Hisob va ma'lumotni o'chirish"), id: "delete", text: [
    tr("Hodim hisobini korxona rahbari \"Hodimlar\" bo'limidan o'chiradi. Mijoz o'z ma'lumotini ko'rish, tuzatish yoki o'chirishni korxonadan yoki bizdan so'rashi mumkin."),
    tr("Butun korxona hisobini yoki shaxsiy ma'lumotingizni o'chirish uchun quyidagi email yoki telefonga murojaat qiling va hisobdagi telefon raqamingizni ayting. So'rov sizdan ekanini tekshirib, ma'lumotni o'chiramiz."),
    tr("Qonun saqlashni talab qiladigan savdo va hisob yozuvlari kerakli muddatgacha qolishi mumkin."),
  ] },
  { title: tr("Bolalar"), id: "", text: [
    tr("Xizmat korxonalar uchun mo'ljallangan, bolalarga qaratilmagan va biz bolalar ma'lumotini ataylab yig'maymiz."),
  ] },
  { title: tr("O'zgarishlar va aloqa"), id: "", text: [
    tr("Siyosat o'zgarsa, yangi matn va sana shu sahifada e'lon qilinadi."),
  ] },
];

export default function Privacy() {
  useThemeColors();
  useEffect(() => {
    document.title = tr("Maxfiylik siyosati — resca.uz");
    if (location.hash === "#delete") document.getElementById("delete")?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, []);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicHeader />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="text-3xl font-bold sm:text-4xl">{tr("Maxfiylik siyosati")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{tr("Oxirgi yangilanish: {0}", UPDATED)}</p>
        {SECTIONS.map(s => (
          <section key={s.title} id={s.id || undefined} className="mt-10 scroll-mt-24">
            <h2 className="mb-3 text-xl font-bold">{s.title}</h2>
            <div className="space-y-3 leading-relaxed text-muted-foreground">{s.text.map(t => <p key={t}>{t}</p>)}</div>
          </section>
        ))}
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-medium text-primary">
          <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          <a href={`tel:${PHONE}`}>{PHONE_TEXT}</a>
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}

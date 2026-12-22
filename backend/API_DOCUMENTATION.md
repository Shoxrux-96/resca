# resca.uz API Dokumentatsiyasi

**Versiya:** 1.0.0  
**Base URL:** `https://resca.uz/api` (production) | `http://localhost:8001/api` (development)  
**OpenAPI (Swagger):** `{BASE_URL}/docs` | **ReDoc:** `{BASE_URL}/redoc`

---

## Umumiy ma'lumot

resca.uz — restoran, kafe, supermarket va do'konlar uchun POS/CRM tizimi. Ikki yo'nalishni qo'llab-quvvatlaydi:

- **HoReCa** — restoran, kafe, fastfood (stollar, oshxona, afitsiantlar)
- **Retail** — supermarket, oziq-ovqat do'konlari (shtrix-kod, ta'minotchilar, ombor)

---

## Autentifikatsiya

Barcha himoyalangan endpointlar **JWT Bearer Token** talab qiladi.

```
Authorization: Bearer <token>
```

Token `POST /api/auth/login` orqali olinadi. Token muddati **7 kun**.

### Namuna:
```bash
# Login
curl -X POST /api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"phone": "900000000", "password": "parol123"}'

# Response:
{
  "user": {"id": 1, "username": "admin", "role": "owner", ...},
  "token": "eyJhbGciOiJIUzI1NiIs..."
}

# Himoyalangan endpointga so'rov
curl /api/venues \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIs..."
```

---

## Telefon raqam formati

Barcha endpointlarda telefon raqam quyidagi formatlarda qabul qilinadi:
- `900000000` (9 raqamli)
- `998900000000` (12 raqamli)
- `+998900000000` (to'liq format)

Ichki formatda doimo `+998XXXXXXXXX` saqlanadi.

---

## Rollar va ruxsatlar

| Rol | Yo'nalish | Ruxsatlar |
|-----|-----------|-----------|
| `owner` | Hammasi | Barcha korxonalar va tizim sozlamalari |
| `admin` | HoReCa | Korxona boshqaruvi, hodimlar, hisobotlar |
| `kassir` | HoReCa | Buyurtma qabul qilish, to'lovlar |
| `waiter` | HoReCa | Buyurtma yaratish, stol boshqaruvi |
| `oshpaz` | HoReCa | Oshxona buyurtmalari, batch holatlari |
| `dastavkachi` | HoReCa | Dastavka buyurtmalari |
| `shop_admin` | Retail | Do'kon boshqaruvi, hodimlar |
| `shop_kassir` | Retail | Kassada sotuv, shtrix-kod |
| `warehouse_manager` | Retail | Ombor boshqaruvi, kirim-chiqim |
| `warehouse_delivery` | Retail | Do'kon dastavkasi |
| `shop_worker` | Retail | Asosiy do'kon operatsiyalari |

---

## Xato javoblari

```json
{
  "detail": "Xato xabari"
}
```

| Status Code | Ma'nosi |
|-------------|---------|
| 400 | Noto'g'ri so'rov (validatsiya xatosi) |
| 401 | Autentifikatsiya kerak yoki token noto'g'ri |
| 403 | Ruxsat yo'q (rol/venue cheklovi) |
| 404 | Ma'lumot topilmadi |
| 422 | Validatsiya xatosi (Pydantic) |
| 500 | Server xatosi |

---

## 1. AUTH — Autentifikatsiya

### POST /api/auth/login
**Tizimga kirish**

Telefon raqam va parol bilan autentifikatsiya. Muvaffaqiyatli kirishda JWT token va foydalanuvchi ma'lumotlari qaytariladi.

**Auth:** Kerak emas

**Request Body:**
```json
{
  "phone": "900000000",
  "password": "parol123"
}
```

| Maydon | Tur | Majburiy | Tavsif |
|--------|-----|----------|--------|
| phone | string | Ha | Telefon raqam (9 yoki 12 raqam) |
| password | string | Ha | Parol |

**Response 200:**
```json
{
  "user": {
    "id": 1,
    "username": "OwnerCrm",
    "role": "owner",
    "name": "Owner",
    "phone": "+998900000000",
    "venueId": null,
    "venueName": null,
    "createdAt": "2026-01-01T00:00:00Z"
  },
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

**Response 401:** `{"detail": "Invalid credentials"}`

---

### GET /api/auth/me
**Joriy foydalanuvchi ma'lumotlari**

JWT token orqali autentifikatsiya qilingan foydalanuvchining to'liq profilini qaytaradi.

**Auth:** Bearer Token

**Response 200:**
```json
{
  "id": 1,
  "username": "admin",
  "role": "owner",
  "name": "Admin Nomi",
  "phone": "+998901234567",
  "venueId": 1,
  "venueName": "Milliy Taomlar",
  "createdAt": "2026-01-01T00:00:00Z"
}
```

---

### POST /api/auth/logout
**Tizimdan chiqish**

Stateless JWT, klient tomonida tokenni o'chirish kerak.

**Auth:** Bearer Token

**Response 200:** `{"detail": "logged out"}`

---

## 2. VENUES — Korxonalar

### GET /api/venues
**Barcha korxonalar ro'yxati**

Owner barcha korxonalarni ko'radi, boshqa rollar faqat o'z korxonasini.

**Auth:** Bearer Token

**Response 200:** `Venue[]`

---

### POST /api/venues
**Yangi korxona yaratish**

**Auth:** Bearer Token (owner)

**Request Body:**
```json
{
  "name": "Milliy Taomlar",
  "vertical": "horeca",
  "type": "restaurant",
  "address": "Toshkent, Yunusobod",
  "phone": "+998901234567",
  "latitude": 41.311081,
  "longitude": 69.240562
}
```

| Maydon | Tur | Majburiy | Tavsif |
|--------|-----|----------|--------|
| name | string | Ha | Korxona nomi |
| vertical | "horeca" \| "retail" | Yo'q | Yo'nalish (default: horeca) |
| type | string | Yo'q | Tur: cafe, restaurant, fastfood, supermarket, grocery, minimarket |
| address | string | Yo'q | Manzil |
| phone | string | Yo'q | Telefon |
| email | string | Yo'q | Email |
| inn | string | Yo'q | INN (soliq raqami) |
| region | string | Yo'q | Viloyat |
| district | string | Yo'q | Tuman |
| mahalla | string | Yo'q | Mahalla |
| latitude | float | Yo'q | Kenglik |
| longitude | float | Yo'q | Uzunlik |
| logoUrl | string | Yo'q | Logo rasm URL |
| instagram | string | Yo'q | Instagram |
| telegram | string | Yo'q | Telegram |
| facebook | string | Yo'q | Facebook |
| telegramBotToken | string | Yo'q | Telegram bot tokeni |

---

### GET /api/venues/{id}
**Korxona ma'lumotlari**

**Auth:** Bearer Token  
**Path:** `id` — korxona IDsi

---

### PATCH /api/venues/{id}
**Korxona ma'lumotlarini yangilash**

Faqat yuborilgan maydonlar o'zgartiriladi.

**Auth:** Bearer Token (owner/admin)

---

### DELETE /api/venues/{id}
**Korxonani o'chirish**

**Auth:** Bearer Token (owner)

---

### POST /api/venues/{id}/assign-admin
**Korxonaga admin tayinlash**

**Auth:** Bearer Token (owner)

**Request Body:** `{"userId": 5}`

---

### GET /api/venues/{id}/stats
**Korxona statistikasi**

Buyurtmalar soni, bugungi sotuv, mahsulotlar soni, hodimlar soni.

**Auth:** Bearer Token

---

## 3. STAFF — Hodimlar

### GET /api/venues/{venueId}/roles
**Korxona rollari ro'yxati**

Korxona yo'nalishiga mos rollarni qaytaradi.

**Auth:** Bearer Token

**Response 200:**
```json
[
  {"value": "admin", "label": "Administrator"},
  {"value": "kassir", "label": "Kassir"},
  {"value": "waiter", "label": "Afitsiant"}
]
```

---

### GET /api/venues/{venueId}/users
**Korxona hodimlar ro'yxati**

**Auth:** Bearer Token (admin/owner)

---

### POST /api/venues/{venueId}/users
**Yangi hodim qo'shish**

**Auth:** Bearer Token (admin/owner)

**Request Body:**
```json
{
  "phone": "901234567",
  "password": "Parol123",
  "name": "Ali Valiyev",
  "role": "waiter"
}
```

| Maydon | Tur | Majburiy | Tavsif |
|--------|-----|----------|--------|
| phone | string | Ha | Telefon raqam |
| password | string | Ha | Parol |
| name | string | Yo'q | To'liq ism |
| role | string | Yo'q | Rol (default: korxona turiga qarab) |
| username | string | Yo'q | Foydalanuvchi nomi (auto-generate) |

**Response 201:** `WaiterUser`

---

### DELETE /api/venues/{venueId}/users/{userId}
**Hodimni o'chirish**

**Auth:** Bearer Token (admin/owner)  
**Response:** 204 No Content

---

### PUT /api/venues/{venueId}/waiters/{waiterId}
**Hodim ma'lumotlarini yangilash**

**Auth:** Bearer Token (admin/owner)

---

## 4. PRODUCTS — Mahsulotlar

### GET /api/venues/{venueId}/products
**Mahsulotlar ro'yxati**

**Auth:** Bearer Token

**Response 200:**
```json
[
  {
    "id": 1,
    "venueId": 1,
    "name": "Osh",
    "price": 35000.0,
    "category": "Asosiy taomlar",
    "description": "Milliy palov",
    "imageUrl": null,
    "barcode": null,
    "stock": null,
    "isAvailable": true,
    "createdAt": "2026-01-01T00:00:00Z"
  }
]
```

---

### POST /api/venues/{venueId}/products
**Yangi mahsulot qo'shish**

**Auth:** Bearer Token

**Request Body:**
```json
{
  "name": "Osh",
  "price": 35000,
  "category": "Asosiy taomlar",
  "description": "Milliy palov",
  "imageUrl": "https://...",
  "barcode": "4780001234567"
}
```

---

### PATCH /api/venues/{venueId}/products/{id}
**Mahsulotni yangilash**

**Auth:** Bearer Token

---

### DELETE /api/venues/{venueId}/products/{id}
**Mahsulotni o'chirish**

**Auth:** Bearer Token  
**Response:** 204 No Content

---

### GET /api/venues/{venueId}/products/{productId}/recipe
**Mahsulot retsepti**

Ombor ingredientlari bilan bog'liq retseptni qaytaradi.

**Auth:** Bearer Token

---

### PUT /api/venues/{venueId}/products/{productId}/recipe
**Mahsulot retseptini belgilash**

**Auth:** Bearer Token

**Request Body:**
```json
{
  "items": [
    {"inventoryItemId": 1, "quantity": 0.5},
    {"inventoryItemId": 3, "quantity": 0.2}
  ]
}
```

---

## 5. ORDERS — Buyurtmalar

### GET /api/venues/{venueId}/open-orders
**Ochiq buyurtmalar ro'yxati**

Hozirda ochiq (yopilmagan) buyurtmalar. Stol, afitsiant, holat bo'yicha filtrlash.

**Auth:** Bearer Token  
**Query:** `status_filter` — holat bo'yicha filtrlash

**Response 200:** `ActiveOrder[]`

---

### POST /api/venues/{venueId}/open-orders
**Yangi buyurtma ochish**

**Auth:** Bearer Token

**Request Body:**
```json
{
  "tableId": 5,
  "items": [
    {"productId": 1, "quantity": 2, "discountPct": 0},
    {"productId": 3, "quantity": 1, "discountPct": 10}
  ],
  "customerName": "Ali",
  "notes": "Yengil tayyorlang"
}
```

---

### POST /api/venues/{venueId}/open-orders/{orderId}/items
**Buyurtmaga element qo'shish**

**Auth:** Bearer Token

**Request Body:**
```json
{
  "items": [
    {"productId": 5, "quantity": 1, "discountPct": 0}
  ]
}
```

---

### POST /api/venues/{venueId}/open-orders/{orderId}/send-batch
**Oshxonaga yuborish**

Buyurtmadagi yangi (draft) elementlarni oshxonaga yuboradi. Batch raqami avtomatik beriladi.

**Auth:** Bearer Token

---

### PATCH /api/venues/{venueId}/open-orders/{orderId}/batch/{batchNumber}/status
**Batch holatini yangilash**

**Auth:** Bearer Token (oshpaz)

**Request Body:** `{"status": "ready"}`

Holatlar: `sent` → `preparing` → `ready`

---

### PATCH /api/venues/{venueId}/open-orders/{orderId}/batch/{batchNumber}/serve
**Batchni uzatish**

Tayyor batchni mijozga uzatildi deb belgilash.

**Auth:** Bearer Token (waiter)

---

### DELETE /api/venues/{venueId}/open-orders/{orderId}/items/{itemId}
**Elementni bekor qilish (storno)**

**Auth:** Bearer Token  
**Response:** 204 No Content

---

### POST /api/venues/{venueId}/open-orders/{orderId}/pay
**Buyurtmani to'lash va yopish**

**Auth:** Bearer Token

**Request Body:**
```json
{
  "paymentType": "cash",
  "discountPct": 5,
  "customerName": "Ali Valiyev",
  "customerId": 1,
  "notes": "Doimiy mijoz"
}
```

| Maydon | Tur | Majburiy | Tavsif |
|--------|-----|----------|--------|
| paymentType | "cash" \| "card" \| "transfer" \| "debt" | Ha | To'lov turi |
| discountPct | float | Yo'q | Chegirma foizi |
| customerName | string | Yo'q | Mijoz nomi |
| customerId | int | Yo'q | Doimiy mijoz IDsi (qarz uchun) |
| paymentSplit | object | Yo'q | Aralash to'lov: `{cash: 50000, card: 30000}` |

---

### GET /api/venues/{venueId}/orders
**Yopilgan buyurtmalar tarixi**

**Auth:** Bearer Token  
**Query:** `start_date`, `end_date` (ISO format: `2026-01-01`)

---

### POST /api/venues/{venueId}/orders
**Tezkor buyurtma (kassada)**

Buyurtmani bir qadamda yaratish va yopish.

**Auth:** Bearer Token

**Request Body:**
```json
{
  "paymentType": "cash",
  "items": [
    {"productId": 1, "quantity": 2, "discountPct": 0}
  ],
  "customerName": "Nameless"
}
```

---

## 6. CUSTOMERS — Mijozlar

### GET /api/venues/{venueId}/customers
**Auth:** Bearer Token  
**Query:** `search` — ism yoki telefon bo'yicha qidirish

### POST /api/venues/{venueId}/customers
**Request Body:** `{"name": "Ali", "phone": "901234567"}`

### GET /api/venues/{venueId}/customers/{id}
Mijoz va uning buyurtmalar tarixi.

---

## 7. DEBTS — Qarzlar

### GET /api/venues/{venueId}/debts
**Auth:** Bearer Token  
**Query:** `status` — `unpaid` | `paid`

### PATCH /api/venues/{venueId}/debts/{id}/pay
**Request Body:** `{"amount": 50000, "paymentType": "cash"}`

---

## 8. ROOMS — Xonalar va Stollar

### GET /api/venues/{venueId}/rooms
### POST /api/venues/{venueId}/rooms
**Request Body:** `{"name": "VIP Zal", "description": "Maxsus xona"}`

### GET /api/venues/{venueId}/tables
### POST /api/venues/{venueId}/tables
**Request Body:** `{"number": 1, "name": "1-stol", "capacity": 4, "roomId": 1}`

### GET /api/venues/{venueId}/occupied-tables
Band stollar (ochiq buyurtma bor).

### GET /api/venues/{venueId}/room-bookings
**Query:** `date` — sana bo'yicha filtrlash

### POST /api/venues/{venueId}/room-bookings
**Request Body:**
```json
{
  "roomId": 1,
  "tableId": 5,
  "customerName": "Ali Valiyev",
  "customerPhone": "+998901234567",
  "startAt": "2026-01-15T18:00:00Z",
  "endAt": "2026-01-15T21:00:00Z",
  "notes": "Tug'ilgan kun"
}
```

---

## 9. INVENTORY — Ombor

### GET /api/venues/{venueId}/inventory
**Auth:** Bearer Token

**Response 200:**
```json
[
  {
    "id": 1,
    "venueId": 1,
    "name": "Guruch",
    "category": "Don mahsulotlari",
    "itemType": "ingredient",
    "unit": "kg",
    "quantity": 50.0,
    "minQuantity": 10.0,
    "costPrice": 15000.0,
    "sellPrice": 0,
    "barcode": null,
    "expiryDate": null,
    "createdAt": "2026-01-01T00:00:00Z"
  }
]
```

### POST /api/venues/{venueId}/inventory
**Request Body:**
```json
{
  "name": "Guruch",
  "category": "Don mahsulotlari",
  "unit": "kg",
  "quantity": 50,
  "minQuantity": 10,
  "costPrice": 15000,
  "itemType": "ingredient"
}
```

### POST /api/venues/{venueId}/inventory/transaction
**Request Body:**
```json
{
  "inventoryItemId": 1,
  "type": "in",
  "quantity": 25,
  "note": "Yangi partiya kirim"
}
```

| type | Tavsif |
|------|--------|
| `in` | Kirim (miqdor oshadi) |
| `out` | Chiqim (miqdor kamayadi) |

### GET /api/venues/{venueId}/inventory/alerts
Miqdori minimum darajadan past bo'lgan mahsulotlar.

---

## 10. SETTINGS — Sozlamalar

### GET /api/venues/{venueId}/settings
### PATCH /api/venues/{venueId}/settings

**Mavjud sozlamalar:**
```json
{
  "currency": "UZS",
  "language": "uz",
  "receiptHeader": "Chek sarlavhasi",
  "receiptFooter": "Rahmat!",
  "onlineOrdersEnabled": true,
  "waiterGiveDiscount": false,
  "kassirGiveDiscount": true,
  "waiterCancelOrder": false,
  "kassirCancelReceipt": true
}
```

---

## 11. EXPENSES — Xarajatlar va Moliya

### GET /api/venues/{venueId}/expenses
**Query:** `start_date`, `end_date`

### POST /api/venues/{venueId}/expenses
**Request Body:**
```json
{
  "category": "Kommunal",
  "amount": 500000,
  "description": "Elektr energiya"
}
```

### GET /api/venues/{venueId}/finance/summary
Moliyaviy xulosa: sotuv, xarajat, sof foyda.

### GET /api/venues/{venueId}/finance/chart
Kunlik grafik ma'lumotlari.

### GET /api/venues/{venueId}/finance/product-expenses
Mahsulot tannarxi va foyda.

---

## 12. REPORTS — Hisobotlar

### GET /api/venues/{venueId}/summary
Bugungi qisqa statistika.

### GET /api/venues/{venueId}/dashboard
To'liq boshqaruv paneli: bugungi sotuv, top mahsulotlar, soatlik grafik.

### GET /api/venues/{venueId}/report
Batafsil hisobot. **Query:** `start_date`, `end_date`

### GET /api/venues/{venueId}/analytics/products
Mahsulot analitikasi. **Query:** `start_date`, `end_date`, `limit`

---

## 13. OWNER — Tizim egasi

### GET /api/owner/summary
Barcha korxonalar bo'yicha umumiy statistika.

### GET /api/owner/dashboard
To'liq owner dashboard: sotuv, obunalar, to'lovlar, top korxonalar.

### GET /api/owner/reports
Barcha korxonalar bo'yicha hisobotlar. **Query:** `start_date`, `end_date`, `venue_id`

---

## 14. TARIFFS — Tarif rejalar

### GET /api/tariff-plans
**Query:** `vertical` — `horeca` | `retail` | `all`

**Response 200:**
```json
[
  {
    "id": 1,
    "name": "HoReCa Free",
    "vertical": "horeca",
    "price": 0,
    "durationDays": 10,
    "maxProducts": 20,
    "maxOrders": 100,
    "features": ["Asosiy POS", "1 hodim"]
  }
]
```

### GET /api/venues/{venue_id}/subscription
Korxona obunasi holati va qolgan kunlar.

### POST /api/venues/{venue_id}/subscription
**Request Body:** `{"tariffPlanId": 2}`

### GET /api/payments
To'lovlar tarixi.

### POST /api/payments
**Request Body:**
```json
{
  "venueId": 1,
  "amount": 299000,
  "paymentType": "card",
  "note": "Oylik to'lov"
}
```

---

## 15. PUSH — Push xabarnomalar

### GET /api/push/vapid-key
VAPID public kalit (push obuna uchun).

### POST /api/push/subscribe
**Request Body:**
```json
{
  "endpoint": "https://fcm.googleapis.com/...",
  "keys": {
    "p256dh": "...",
    "auth": "..."
  }
}
```

### POST /api/push/unsubscribe
### POST /api/push/test

---

## 16. TELEGRAM — Bot integratsiya

### POST /api/user/telegram/link
Foydalanuvchi Telegram hisobini ulash.

### POST /api/venues/{venue_id}/telegram/setup-webhook
Bot webhookni sozlash.

### GET /api/venues/{venue_id}/telegram/webhook-info
Bot webhook holati.

### GET /api/venues/{venueId}/telegram/customers
Telegram orqali buyurtma bergan mijozlar.

---

## 17. ONLINE ORDERS — Online buyurtmalar

### GET /api/venues/{venueId}/online-orders
**Auth:** Bearer Token  
**Query:** `status` — `pending` | `confirmed` | `preparing` | `ready` | `delivered` | `cancelled`

### PATCH /api/venues/{venueId}/online-orders/{orderId}/status
**Request Body:** `{"status": "confirmed"}`

**Holatlar oqimi:** `pending` → `confirmed` → `preparing` → `ready` → `delivered`

---

## 18. PUBLIC — Ommaviy API

Autentifikatsiya kerak emas.

### GET /api/public/venues/{venueId}
Korxona ommaviy ma'lumotlari.

### GET /api/public/venues/{venueId}/menu
Korxona menyusi (kategoriya bo'yicha guruhlangan).

### GET /api/public/menu/by-name/{venueName}
Menyu korxona nomi bo'yicha.

### POST /api/public/online-orders/{venueId}
**Request Body:**
```json
{
  "customerName": "Ali",
  "customerPhone": "+998901234567",
  "items": [
    {"productId": 1, "quantity": 2},
    {"productId": 3, "quantity": 1}
  ],
  "notes": "Tez yetkazib bering"
}
```

### GET /api/public/online-orders/{venueId}/history
**Query:** `phone` — mijoz telefon raqami

---

## 19. RETAIL — Supermarket

### GET /api/retail/suppliers
Ta'minotchilar ro'yxati.

### POST /api/retail/suppliers
**Request Body:**
```json
{
  "name": "Nestle O'zbekiston",
  "phone": "+998901234567",
  "address": "Toshkent",
  "companyName": "Nestle"
}
```

### GET /api/retail/products/barcode/{barcode}
Shtrix-kod bo'yicha mahsulot topish. POS kassada skaner uchun.

### GET /api/retail/price-history/{product_id}
Narx o'zgarish tarixi.

### GET /api/retail/supplier-orders
Ta'minotchilarga berilgan buyurtmalar.

### POST /api/retail/supplier-orders
**Request Body:**
```json
{
  "supplierId": 1,
  "venueId": 1,
  "items": [
    {"productId": 5, "quantity": 100, "unitPrice": 5000}
  ],
  "notes": "Tezkor buyurtma"
}
```

### PATCH /api/retail/supplier-orders/{order_id}/status
**Request Body:** `{"status": "delivered"}`

Holatlar: `pending` → `shipped` → `delivered` | `cancelled`

### GET /api/retail/inventory/alerts
Retail ombor ogohlantirishlari (minimum darajadan past).

---

## 20. AI ANALYTICS — Sun'iy intellekt tahlili

> **Tarif:** Faqat Premium tarif reja yoki sinov muddati davomida mavjud.

Barcha AI endpointlar `/api/venues/{venueId}/ai/` prefiksi bilan.

### GET /api/venues/{venueId}/ai/dashboard
**AI dashboard** — barcha AI funksiyalarning qisqa xulosasi.

### GET /api/venues/{venueId}/ai/sales-forecast
**Savdo prognozi (ML)** — kelgusi 7 kunlik prognoz. Query: `days` (7-90).

### GET /api/venues/{venueId}/ai/smart-report
**AI aqlli hisobot** — avtomatik hisobot. Query: `period` (daily/weekly/monthly).

### GET /api/venues/{venueId}/ai/demand-prediction
**Talab va taklif prognozi** — mahsulotlarga talab o'zgarishi. Query: `days` (7-90).

### GET /api/venues/{venueId}/ai/inventory-ai
**Ombor aqlli boshqaruvi** — buyurtma takliflari, optimal min stock, ogohlantirish.

### GET /api/venues/{venueId}/ai/recipe-suggestions
**AI retsept takliflari** — ombordagi ingredientlar asosida tayyorlanishi mumkin taomlar.

Batafsil response namunalari uchun Swagger UI: `/docs` → AI Analytics bo'limi.

---

## 21. USERS — Foydalanuvchilar (owner)

### GET /api/users
Barcha foydalanuvchilar. **Auth:** owner

### POST /api/users
Yangi foydalanuvchi. **Auth:** owner

### PUT /api/users/{userId}
Yangilash. **Auth:** owner

### DELETE /api/users/{userId}
O'chirish. **Auth:** owner

---

## 21. HEALTH

### GET /api/healthz
**Auth:** Kerak emas

**Response 200:** `{"status": "ok"}`

Server mavjudligini tekshirish. Mobil ilova buni offline rejimga o'tish uchun ishlatishi mumkin.

---

## Ma'lumot modellari (Schemas)

### User
| Maydon | Tur | Tavsif |
|--------|-----|--------|
| id | int | Foydalanuvchi IDsi |
| username | string | Login nomi |
| role | string | Rol: owner, admin, kassir, waiter, oshpaz, ... |
| name | string? | To'liq ism |
| phone | string? | Telefon: +998XXXXXXXXX |
| venueId | int? | Korxona IDsi |
| venueName | string? | Korxona nomi |
| createdAt | datetime | Yaratilgan sana |

### Venue
| Maydon | Tur | Tavsif |
|--------|-----|--------|
| id | int | Korxona IDsi |
| name | string | Nomi |
| vertical | "horeca" \| "retail" | Yo'nalish |
| type | string | Tur: cafe, restaurant, ... |
| logoUrl | string? | Logo URL |
| address | string? | Manzil |
| phone | string? | Telefon |
| email | string? | Email |
| inn | string? | INN |
| region | string? | Viloyat |
| district | string? | Tuman |
| mahalla | string? | Mahalla |
| latitude | float? | Kenglik |
| longitude | float? | Uzunlik |
| adminId | int? | Admin IDsi |
| adminName | string? | Admin nomi |
| telegramBotToken | string? | Bot tokeni |
| createdAt | datetime | Yaratilgan sana |

### Product
| Maydon | Tur | Tavsif |
|--------|-----|--------|
| id | int | Mahsulot IDsi |
| venueId | int | Korxona IDsi |
| name | string | Nomi |
| price | float | Narxi (UZS) |
| category | string | Kategoriya |
| description | string? | Tavsif |
| imageUrl | string? | Rasm URL |
| barcode | string? | Shtrix-kod |
| stock | int? | Zaxira miqdori |
| isAvailable | bool | Mavjud |
| createdAt | datetime | Yaratilgan sana |

### Order
| Maydon | Tur | Tavsif |
|--------|-----|--------|
| id | int | Buyurtma IDsi |
| venueId | int | Korxona IDsi |
| customerId | int? | Mijoz IDsi |
| customerName | string? | Mijoz nomi |
| totalAmount | float | Jami summa |
| paymentType | string | To'lov turi: cash, card, transfer, debt |
| status | string | Holat: open, preparing, ready, completed, debt, cancelled |
| source | string | Manba: pos, online, telegram |
| createdAt | datetime | Yaratilgan sana |

### InventoryItem
| Maydon | Tur | Tavsif |
|--------|-----|--------|
| id | int | IDsi |
| venueId | int | Korxona IDsi |
| name | string | Nomi |
| category | string | Kategoriya |
| itemType | string | Tur: ingredient, finished |
| unit | string | O'lchov birligi: kg, l, dona |
| quantity | float | Joriy miqdor |
| minQuantity | float | Minimum miqdor |
| costPrice | float | Tannarx |
| barcode | string? | Shtrix-kod |
| expiryDate | string? | Yaroqlilik muddati |
| supplierId | int? | Ta'minotchi IDsi |

### Customer
| Maydon | Tur | Tavsif |
|--------|-----|--------|
| id | int | Mijoz IDsi |
| venueId | int | Korxona IDsi |
| name | string | To'liq ism |
| phone | string? | Telefon |
| totalDebt | float | Jami qarz |
| createdAt | datetime | Yaratilgan sana |

---

## Mobil ilova uchun tavsiyalar

### 1. Autentifikatsiya oqimi
1. `POST /api/auth/login` → token olish
2. Tokenni SecureStorage da saqlash
3. Har bir so'rovda `Authorization: Bearer <token>` yuborish
4. 401 xato kelsa → login sahifasiga yo'naltirish

### 2. Offline rejim
- `GET /api/healthz` orqali server mavjudligini tekshirish
- Mahsulotlar va kategoriyalarni keshda saqlash
- Buyurtmalarni offline yaratib, online bo'lganda sinxronlash

### 3. Real-time yangilanishlar
- Buyurtma holatlari uchun polling (har 10-15 soniya)
- Push xabarnomalari orqali muhim bildirishnomalar
- Oshxona paneli uchun tezkor yangilanish

### 4. Rol asosida interfeys
- Login dan keyin `role` ga qarab bosh sahifani aniqlash
- Waiter → buyurtma yaratish, stol ko'rish
- Kassir → to'lov qabul qilish, hisobotlar
- Oshpaz → oshxona paneli, batch holatlari
- Admin → to'liq boshqaruv

### 5. Barcode skanerlash (Retail)
- `GET /api/retail/products/barcode/{barcode}` orqali tezkor qidirish
- Kamera yoki tashqi USB skaner orqali

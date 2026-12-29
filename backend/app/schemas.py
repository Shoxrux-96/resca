from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Generic, List, Optional, Literal, Dict, Any, TypeVar

from pydantic import AfterValidator, BaseModel, Field

from .i18n import tr
T = TypeVar("T")

# Kiruvchi son chegaralari: manfiy narx yoki miqdor hisobni buzmasin (NUMERIC(12,2) ga ham sig'adi)
Money = Annotated[float, Field(ge=0, lt=1e10, allow_inf_nan=False)]


def _new_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError(tr("Parol kamida 8 ta belgi bo'lsin"))
    if len(value.encode()) > 72:
        raise ValueError(tr("Parol juda uzun"))
    return value


NewPassword = Annotated[str, AfterValidator(_new_password)]
Quantity = Annotated[float, Field(gt=0, lt=1e9, allow_inf_nan=False)]
# Taom soni; kasr faqat tarozida sotiladiganida bo'ladi (orders.recalc_open_order_total)
DishQuantity = Annotated[float, Field(gt=0, le=100_000, allow_inf_nan=False)]
Percent = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]


class ApiResponse(BaseModel, Generic[T]):
    success: bool = True
    data: T
    message: Optional[str] = None


class HealthStatus(BaseModel):
    status: str


class LoginInput(BaseModel):
    phone: str = Field(
        min_length=9,
        max_length=13,
        pattern=r"^\+?998?\d{9}$|^\d{9}$",
    )
    password: str = Field(min_length=1, max_length=256)


class User(BaseModel):
    id: int
    role: Literal["owner", "admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker", "supplier"]
    name: Optional[str] = None
    phone: Optional[str] = None
    venueId: Optional[int] = None
    venueName: Optional[str] = None
    createdAt: datetime
    language: Optional[str] = None  # uz | uz-new | ru | en


class LanguageInput(BaseModel):
    language: Literal["uz", "uz-new", "ru", "en"]


ALL_ROLES = Literal["owner", "admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]


class UserInput(BaseModel):
    password: NewPassword
    name: Optional[str] = None
    phone: str  # tizimga kirish logini
    role: ALL_ROLES
    venueId: Optional[int] = None
    salary: Optional[float] = None


class UserUpdate(BaseModel):
    password: Optional[NewPassword] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[ALL_ROLES] = None  # ta'minotchida o'zgarmaydi
    venueId: Optional[int] = None


class ChangePasswordInput(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=256)
    newPassword: str = Field(min_length=8, max_length=72)


class Message(BaseModel):
    detail: str


class Ok(BaseModel):
    ok: bool = True


class Count(BaseModel):
    count: int


class RoleOption(BaseModel):
    value: str
    label: str


class TopProduct(BaseModel):
    productId: int
    productName: str
    totalSold: float
    revenue: float
    unit: Optional[str] = None


class VenueDashboard(BaseModel):
    todayRevenue: float
    todayOrderCount: int
    totalDebt: float
    unpaidDebtCount: int
    lowStockCount: int
    topProducts: list[TopProduct]
    recentOrders: list[dict]


class ProductProfit(BaseModel):
    productId: int
    productName: str
    quantitySold: float
    revenue: float
    costTotal: float
    profit: float
    profitMargin: float


class ProductAnalytics(BaseModel):
    topProfit: list[ProductProfit]
    bottomProfit: list[ProductProfit]
    topSold: list[ProductProfit]
    bottomSold: list[ProductProfit]


class ProductExpense(BaseModel):
    itemName: Optional[str] = None
    quantity: float
    unit: str
    costPrice: float
    totalCost: float


class ProductExpenses(BaseModel):
    total: float
    totalExact: str
    details: list[ProductExpense]


class AuthResponse(BaseModel):
    user: User
    token: str


class VenueBase(BaseModel):
    name: str
    vertical: Literal["horeca", "retail"] = "horeca"
    type: Literal["cafe", "restaurant", "fastfood", "supermarket", "grocery", "minimarket"] = "cafe"
    logoUrl: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    inn: Optional[str] = None
    region: Optional[str] = None
    district: Optional[str] = None
    mahalla: Optional[str] = None
    instagram: Optional[str] = None
    telegram: Optional[str] = None
    facebook: Optional[str] = None
    telegramBotToken: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class VenueInput(VenueBase):
    pass


class VenueUpdate(BaseModel):
    name: Optional[str] = None
    vertical: Optional[Literal["horeca", "retail"]] = None
    type: Optional[Literal["cafe", "restaurant", "fastfood", "supermarket", "grocery", "minimarket"]] = None
    logoUrl: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    inn: Optional[str] = None
    region: Optional[str] = None
    district: Optional[str] = None
    mahalla: Optional[str] = None
    instagram: Optional[str] = None
    telegram: Optional[str] = None
    facebook: Optional[str] = None
    telegramBotToken: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class Venue(VenueBase):
    id: int
    adminId: Optional[int] = None
    adminName: Optional[str] = None
    createdAt: datetime


class AdminAssignInput(BaseModel):
    userId: int


class VenueStats(BaseModel):
    todaySales: float
    totalRevenue: float
    totalDebts: float
    productCount: int
    orderCount: int


class ProductBase(BaseModel):
    name: str
    price: float
    costPrice: Optional[float] = 0
    category: str
    description: Optional[str] = None
    imageUrl: Optional[str] = None
    barcode: Optional[str] = None
    stock: Optional[float] = None
    unit: Optional[str] = "dona"
    packUnit: Optional[str] = None
    packSize: Optional[float] = 1
    packPrice: Optional[float] = None
    manufacturer: Optional[str] = None
    country: Optional[str] = None
    productionDate: Optional[str] = None
    lotNumber: Optional[str] = None
    expiryDate: Optional[str] = None
    isScale: Optional[bool] = False
    isAvailable: Optional[bool] = True


class ProductInput(ProductBase):
    price: Money
    costPrice: Optional[Money] = 0
    stock: Optional[Money] = None
    packSize: Optional[Money] = 1
    packPrice: Optional[Money] = None
    minQuantity: Optional[Money] = None  # kafeda: ombordagi eng kam miqdor


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    price: Optional[Money] = None
    costPrice: Optional[Money] = None
    category: Optional[str] = None
    description: Optional[str] = None
    imageUrl: Optional[str] = None
    barcode: Optional[str] = None
    stock: Optional[Money] = None
    unit: Optional[str] = None
    packUnit: Optional[str] = None
    packSize: Optional[Money] = None
    packPrice: Optional[Money] = None
    manufacturer: Optional[str] = None
    country: Optional[str] = None
    productionDate: Optional[str] = None
    lotNumber: Optional[str] = None
    expiryDate: Optional[str] = None
    isScale: Optional[bool] = None
    isAvailable: Optional[bool] = None
    minQuantity: Optional[Money] = None  # kafeda: ombordagi eng kam miqdor


class ProductImageInput(BaseModel):
    image: str = Field(max_length=1_000_000, description="data:image/jpeg;base64,... (JPEG, PNG yoki WebP)")


class Product(ProductBase):
    id: int
    venueId: int
    createdAt: datetime
    # Do'kon partiyalari (faqat ro'yxatda to'ldiriladi)
    lastCostPrice: Optional[float] = None
    batchCount: int = 0
    stockCost: Optional[float] = None
    stockCostExact: Optional[str] = None  # float sig'dirolmaydigan kasr bilan


class ProductBatchSchema(BaseModel):
    id: int
    source: str
    waybillNumber: Optional[str] = None
    supplierName: Optional[str] = None
    quantity: float
    remaining: float
    unitCost: Optional[float] = None
    createdAt: datetime
    lotNumber: str
    expiryDate: Optional[str] = None
    soldQuantity: float = 0
    revenue: float = 0
    profit: Optional[float] = 0


class ProductReceiveInput(BaseModel):
    quantity: float = Field(gt=0, lt=1e9)
    unitCost: float = Field(ge=0, lt=1e9)
    price: Optional[float] = Field(default=None, gt=0, lt=1e9)
    lotNumber: Optional[str] = Field(default=None, max_length=60)
    expiryDate: Optional[date] = None
    requestId: str = Field(min_length=8, max_length=64)


class CustomerBase(BaseModel):
    name: str
    phone: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None


class CustomerInput(CustomerBase):
    pass


class Customer(CustomerBase):
    id: int
    venueId: int
    totalDebt: float
    createdAt: datetime


class OrderItemInput(BaseModel):
    productId: int
    quantity: DishQuantity
    discountPct: Optional[float] = Field(default=0, ge=0, le=100)


class OrderItem(BaseModel):
    productId: int
    productName: str
    quantity: float
    unitPrice: float
    discountPct: Optional[float] = 0
    total: float


class PaymentSplit(BaseModel):
    cash: Optional[Money] = 0
    card: Optional[Money] = 0
    transfer: Optional[Money] = 0
    debt: Optional[Money] = 0


class OrderBase(BaseModel):
    customerId: Optional[int] = None
    roomId: Optional[int] = None
    tableId: Optional[int] = None
    tableNumber: Optional[int] = None
    roomName: Optional[str] = None
    paymentType: Literal["cash", "card", "transfer", "debt"]
    paymentSplit: Optional[PaymentSplit] = None
    discountAmount: Optional[float] = 0
    promoCode: Optional[str] = None
    notes: Optional[str] = None


class OrderInput(OrderBase):
    items: List[OrderItemInput] = Field(min_length=1)


class Order(BaseModel):
    id: int
    venueId: int
    customerId: Optional[int] = None
    customerName: Optional[str] = None
    cashierId: Optional[int] = None
    cashierName: Optional[str] = None
    totalAmount: float
    discountAmount: float = 0
    serviceAmount: float = 0  # xizmat haqi, totalAmount ichida
    promoCode: Optional[str] = None
    paymentType: Literal["cash", "card", "transfer", "debt", "mixed"]
    paymentSplit: Optional[PaymentSplit] = None
    status: Literal["open", "preparing", "ready", "completed", "debt", "cancelled"]
    source: str = "pos"
    notes: Optional[str] = None
    createdAt: datetime


class OrderDetail(Order):
    items: List[OrderItem]


# --- Waiter/Open Orders API (used by lib/api-client-react/src/waiter-api.ts) ---

class OpenOrderItem(OrderItem):
    id: int
    batchNumber: Optional[int] = None
    itemStatus: str = "draft"
    sentAt: Optional[datetime] = None


class ActiveOrder(BaseModel):
    id: int
    venueId: int
    tableId: Optional[int] = None
    tableNumber: Optional[int] = None
    roomId: Optional[int] = None
    roomName: Optional[str] = None
    waiterId: Optional[int] = None
    waiterName: Optional[str] = None
    totalAmount: float
    servicePct: float = 0
    serviceAmount: float = 0  # xizmat haqi, totalAmount ichida
    notes: Optional[str] = None
    source: str = "pos"
    status: str = "open"
    waiterClosed: bool = False
    createdAt: datetime
    items: List[OpenOrderItem]


class KitchenStatusUpdate(BaseModel):
    status: str  # "preparing" or "ready"


class SendBatchInput(BaseModel):
    pass  # empty body, just triggers the send


class UpdateBatchStatusInput(BaseModel):
    status: str  # "preparing" or "ready"


class StornoItemInput(BaseModel):
    quantity: DishQuantity


class WaiterUser(BaseModel):
    id: int
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    venueId: Optional[int] = None
    salary: Optional[float] = None
    createdAt: datetime


class CreateWaiterInput(BaseModel):
    password: NewPassword
    name: Optional[str] = None
    phone: str  # tizimga kirish logini
    role: Optional[Literal["admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]] = "waiter"
    salary: Optional[float] = None


class UpdateWaiterInput(BaseModel):
    password: Optional[NewPassword] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[Literal["admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]] = None
    salary: Optional[float] = None


class CreateOpenOrderItemInput(BaseModel):
    productId: int
    quantity: DishQuantity
    discountPct: Optional[float] = Field(default=0, ge=0, le=100)


class CreateOpenOrderInput(BaseModel):
    sendToKitchen: bool = False  # saqlash va oshxonaga yuborish bitta amalda
    tableId: Optional[int] = None
    tableNumber: Optional[int] = None
    roomId: Optional[int] = None
    roomName: Optional[str] = None
    items: List[CreateOpenOrderItemInput] = Field(min_length=1)
    notes: Optional[str] = None


class UpdateOpenOrderInput(BaseModel):
    sendToKitchen: bool = False
    items: List[CreateOpenOrderItemInput] = Field(min_length=1)
    notes: Optional[str] = None
    waiterClosed: Optional[bool] = None


class BillPart(BaseModel):
    itemId: int
    quantity: DishQuantity


class MoveOrderInput(BaseModel):
    tableId: int
    merge: bool = False  # yangi stolda ochiq hisob bo'lsa, unga qo'shishga rozilik


class PayOpenOrderInput(BaseModel):
    paymentType: Literal["cash", "card", "transfer", "debt"]
    paymentSplit: Optional[PaymentSplit] = None
    customerId: Optional[int] = None
    notes: Optional[str] = None
    items: Optional[List[CreateOpenOrderItemInput]] = Field(default=None, min_length=1)
    tableId: Optional[int] = None  # agar berilsa, shu stoldagi barcha yopiq buyurtmalarni birlashtirib to'lash
    parts: Optional[List[BillPart]] = Field(default=None, min_length=1, max_length=500,
                                            description="Hisobning faqat shu taomlarini to'lash; qolgani ochiq qoladi")


class PayOpenOrderResult(BaseModel):
    id: int
    status: str
    totalAmount: float
    orderCount: int = 1  # nechta buyurtma birlashtirilgani


class RoomBase(BaseModel):
    name: str
    description: Optional[str] = None


class RoomInput(RoomBase):
    pass


class RoomUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    isActive: Optional[bool] = None


class TableBase(BaseModel):
    roomId: Optional[int] = None
    number: int
    name: Optional[str] = None
    capacity: Optional[int] = None


class TableInput(TableBase):
    pass


class TableUpdate(BaseModel):
    roomId: Optional[int] = None
    number: Optional[int] = None
    name: Optional[str] = None
    capacity: Optional[int] = None
    isActive: Optional[bool] = None


class Room(RoomBase):
    id: int
    venueId: int
    isActive: bool
    createdAt: datetime


class Table(TableBase):
    id: int
    venueId: int
    isActive: bool
    createdAt: datetime


class RoomBookingBase(BaseModel):
    roomId: int
    tableId: Optional[int] = None
    customerName: str
    customerPhone: Optional[str] = None
    startAt: datetime
    endAt: datetime
    notes: Optional[str] = None


class RoomBookingInput(RoomBookingBase):
    pass


class RoomBookingUpdate(BaseModel):
    customerName: Optional[str] = None
    customerPhone: Optional[str] = None
    startAt: Optional[datetime] = None
    endAt: Optional[datetime] = None
    notes: Optional[str] = None
    status: Optional[Literal["active", "completed", "cancelled"]] = None


class RoomBooking(RoomBookingBase):
    id: int
    venueId: int
    status: Literal["active", "completed", "cancelled"]
    createdAt: datetime


class Debt(BaseModel):
    id: int
    venueId: int
    customerId: int
    customerName: str
    customerPhone: Optional[str] = None
    orderId: int
    amount: float
    paidAmount: float
    remaining: float
    status: Literal["unpaid", "paid", "partial"]
    paidAt: Optional[datetime] = None
    createdAt: datetime


class DebtPayInput(BaseModel):
    amount: Quantity
    method: Optional[Literal["cash", "card", "transfer"]] = None


class CustomerDebtPayInput(BaseModel):
    amount: float
    method: Literal["cash", "card", "transfer"]


class CustomerDebtPayResult(BaseModel):
    paid: float
    remaining: float


class DebtPayment(BaseModel):
    id: int
    customerId: int
    customerName: str
    customerPhone: Optional[str] = None
    amount: float
    method: Literal["cash", "card", "transfer"]
    userId: Optional[int] = None
    userName: Optional[str] = None
    createdAt: datetime


class DebtMethodTotals(BaseModel):
    total: float = 0
    cash: float = 0
    card: float = 0
    transfer: float = 0


class DebtCollector(DebtMethodTotals):
    userId: Optional[int] = None
    userName: Optional[str] = None
    count: int


class DebtCollections(DebtMethodTotals):
    count: int
    collectors: list[DebtCollector]
    payments: list[DebtPayment]


class ProfitTotals(BaseModel):
    revenue: float
    cost: float
    expenses: float
    profit: float
    salesCount: int
    exact: dict[str, str]  # shu summalar to'liq kasri bilan


class ProfitPoint(ProfitTotals):
    date: str  # davr boshi, YYYY-MM-DD


class ProfitSeries(BaseModel):
    totals: ProfitTotals
    points: list[ProfitPoint]


class ProfitReport(BaseModel):
    today: ProfitTotals
    daily: ProfitSeries    # tanlangan oyning kunlari
    monthly: ProfitSeries  # tanlangan yilning oylari
    yearly: ProfitSeries   # so'nggi 5 yil
    missingCost: list[str]  # sotilgan, lekin tannarxi kiritilmagan mahsulotlar


class DashboardMetric(BaseModel):
    total: Optional[float]
    today: Optional[float]
    totalExact: Optional[str] = None
    todayExact: Optional[str] = None
    values: list[Optional[float]]  # har bir davr (kun yoki oy) uchun; None = ma'lumot yo'q


class DashboardTopItem(BaseModel):
    id: Optional[int] = None
    name: str
    total: float
    totalExact: Optional[str] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    count: Optional[int] = None
    remaining: Optional[float] = None
    values: list[float]


class RetailDashboardData(BaseModel):
    buckets: list[str]
    metrics: dict[str, DashboardMetric]
    remainingDebt: float
    debtorsCount: int
    topProducts: list[DashboardTopItem]
    topCashiers: list[DashboardTopItem]
    topDebtors: list[DashboardTopItem]
    topProfit: Optional[list[DashboardTopItem]] = None  # faqat admin uchun


class SalesReportMonth(BaseModel):
    month: int
    monthName: str
    revenue: float
    orderCount: int


class SalesReport(BaseModel):
    year: int
    totalRevenue: float
    totalOrders: int
    monthlySales: List[SalesReportMonth]
    allOrders: List[OrderDetail]


class DashboardSummary(BaseModel):
    todayRevenue: float
    todayOrderCount: int
    totalDebt: float
    unpaidDebtCount: int
    topProducts: List[TopProduct]
    recentOrders: List[Order]


class VenueStat(BaseModel):
    venueId: int
    venueName: str
    todayRevenue: float
    totalDebt: float
    orderCount: int


class OwnerSummary(BaseModel):
    totalVenues: int
    totalRevenue: float
    totalDebt: float
    venueStats: List[VenueStat]


class PublicVenue(BaseModel):
    id: int
    name: str
    type: str
    logoUrl: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    instagram: Optional[str] = None
    telegram: Optional[str] = None
    facebook: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class PublicProduct(BaseModel):
    id: int
    name: str
    price: float
    category: str
    description: Optional[str] = None
    imageUrl: Optional[str] = None
    weightUnit: Optional[str] = None  # tarozida sotilsa, narxi shu birlikning 1 tasi uchun


class PublicMenu(BaseModel):
    venue: PublicVenue
    products: list[PublicProduct]



# --- Inventory (Omborxona) ---

class InventoryItemBase(BaseModel):
    name: str
    category: str = "boshqa"
    itemType: str = "ingredient"  # direct|ingredient
    imageUrl: Optional[str] = None
    unit: str = "dona"  # sotuv birligi: kg|litr|dona
    packUnit: Optional[str] = None  # kirim birligi: blok|quti|meshok
    packSize: float = 1  # 1 kirim birligida nechta sotuv birligi
    quantity: float = 0  # sotuv birligida umumiy miqdor
    minQuantity: float = 0
    costPrice: float = 0
    sellPrice: float = 0
    barcode: Optional[str] = None
    expiryDate: Optional[str] = None
    supplierId: Optional[int] = None
    isScale: Optional[bool] = False
    manufacturer: Optional[str] = None
    country: Optional[str] = None
    productionDate: Optional[str] = None
    lotNumber: Optional[str] = None


class InventoryItemInput(InventoryItemBase):
    packSize: Quantity = 1
    quantity: Money = 0
    minQuantity: Money = 0
    costPrice: Money = 0
    sellPrice: Money = 0


class InventoryItemUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    itemType: Optional[str] = None
    imageUrl: Optional[str] = None
    unit: Optional[str] = None
    packUnit: Optional[str] = None
    packSize: Optional[Quantity] = None
    quantity: Optional[Money] = None
    minQuantity: Optional[Money] = None
    costPrice: Optional[Money] = None
    sellPrice: Optional[Money] = None
    barcode: Optional[str] = None
    expiryDate: Optional[str] = None
    supplierId: Optional[int] = None
    isScale: Optional[bool] = None
    manufacturer: Optional[str] = None
    country: Optional[str] = None
    productionDate: Optional[str] = None
    lotNumber: Optional[str] = None


class InventoryItem(InventoryItemBase):
    id: int
    venueId: int
    createdAt: datetime


class InventoryTransactionInput(BaseModel):
    itemId: int
    type: Literal["in", "out"]
    quantity: Quantity
    note: Optional[str] = None


class InventoryTransaction(BaseModel):
    id: int
    venueId: int
    itemId: Optional[int] = None  # mahsulot ombordan o'chirilgan bo'lsa bo'sh
    itemName: Optional[str] = None
    type: Literal["in", "out"]
    quantity: float
    note: Optional[str] = None
    createdBy: Optional[int] = None
    createdByName: Optional[str] = None
    createdAt: datetime


class InventoryAlert(BaseModel):
    id: int
    name: str
    unit: str
    quantity: float
    minQuantity: float


# --- Product Recipe (Retsept) ---

class RecipeItemInput(BaseModel):
    inventoryItemId: int
    quantity: Quantity  # bitta taom uchun ketadigan miqdor


class RecipeItem(BaseModel):
    id: int
    inventoryItemId: int
    inventoryItemName: Optional[str] = None
    unit: Optional[str] = None
    quantity: float


# --- Venue Settings (Funksiyalar sozlamalari) ---

class VenueSettingsSchema(BaseModel):
    receiptQrEnabled: bool = True
    receiptLogoEnabled: bool = True
    onlineOrdersEnabled: bool = False
    kassirCancelReceipt: bool = False
    kassirGiveDiscount: bool = False
    roomBookingEnabled: bool = True
    waiterCancelOrder: bool = False
    waiterGiveDiscount: bool = False
    kitchenAutoAccept: bool = False
    servicePercent: float = Field(0, description="Stol hisobiga qo'shiladigan xizmat haqi, foizda")
    inventoryLowAlert: bool = True
    barcodeRequired: bool = False
    expiryTracking: bool = False
    supplierManagement: bool = False
    priceHistoryEnabled: bool = False


class VenueSettingsUpdate(BaseModel):
    receiptQrEnabled: Optional[bool] = None
    receiptLogoEnabled: Optional[bool] = None
    onlineOrdersEnabled: Optional[bool] = None
    kassirCancelReceipt: Optional[bool] = None
    kassirGiveDiscount: Optional[bool] = None
    roomBookingEnabled: Optional[bool] = None
    waiterCancelOrder: Optional[bool] = None
    waiterGiveDiscount: Optional[bool] = None
    kitchenAutoAccept: Optional[bool] = None
    servicePercent: Optional[Percent] = None
    inventoryLowAlert: Optional[bool] = None
    barcodeRequired: Optional[bool] = None
    expiryTracking: Optional[bool] = None
    supplierManagement: Optional[bool] = None
    priceHistoryEnabled: Optional[bool] = None


# --- Expenses (Xarajatlar) ---

class ExpenseInput(BaseModel):
    category: str = Field(min_length=1)
    amount: Annotated[float, Field(gt=0, lt=1e10, allow_inf_nan=False)]
    description: Optional[str] = None
    date: Optional[datetime] = None  # YYYY-MM-DD yoki to'liq ISO vaqt


class ExpenseSchema(BaseModel):
    id: int
    venueId: int
    category: str
    amount: float
    description: Optional[str] = None
    date: datetime
    createdBy: Optional[int] = None
    createdAt: datetime


class FinanceSummary(BaseModel):
    totalRevenue: float
    totalExpenses: float
    netProfit: float
    totalRevenueExact: str
    totalExpensesExact: str
    netProfitExact: str
    # totalExpenses = tannarx + boshqa xarajatlar + isrof
    costExact: str
    otherExact: str
    lossExact: str
    purchasesExact: str  # omborga olingan yuk: pul chiqimi, foydadan sotilgandagina tannarx bo'lib ayiriladi
    missingCost: list[str]  # tannarxi noma'lum sotilgan mahsulotlar: foyda haqiqiydan katta ko'rinadi
    periodLabel: str


class FinanceChartPoint(BaseModel):
    label: str
    revenue: float
    expenses: float
    profit: float
    spent: float  # pul chiqimi: ombor xaridi va boshqa xarajatlar


# --- Web Push Notifications ---

class PushSubscriptionInput(BaseModel):
    endpoint: str
    keys: Dict[str, str]  # {p256dh, auth}
    userAgent: Optional[str] = None


class DeviceInput(BaseModel):
    token: str = Field(min_length=20, max_length=4096, pattern=r"^[\x21-\x7e]+$")  # ilovadagi getDevicePushTokenAsync()


class VapidPublicKeyResponse(BaseModel):
    publicKey: str


# --- Online Orders (Telegram WebApp) ---

class OnlineOrderItem(BaseModel):
    productId: int
    name: str
    quantity: float
    price: float
    imageUrl: Optional[str] = None


class OnlineOrder(BaseModel):
    id: int
    venueId: int
    customerName: str
    customerPhone: Optional[str] = None
    customerAddress: Optional[str] = None
    telegramUserId: Optional[str] = None
    telegramUsername: Optional[str] = None
    items: List[OnlineOrderItem]
    totalAmount: float
    status: Literal["new", "accepted", "preparing", "ready", "delivering", "delivered", "cancelled"]
    notes: Optional[str] = None
    deliveryType: Literal["pickup", "delivery"]
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    acceptedBy: Optional[int] = None
    acceptedByName: Optional[str] = None
    courierId: Optional[int] = None
    courierName: Optional[str] = None
    posOrderId: Optional[int] = None
    createdAt: datetime
    updatedAt: datetime


class OnlineOrderStatusUpdate(BaseModel):
    status: Literal["new", "accepted", "preparing", "ready", "delivering", "delivered", "cancelled"]
    paymentType: Literal["cash", "card", "transfer"] = "cash"  # faqat "delivered" uchun: mijoz qanday to'ladi


# --- Telegram Customers ---

class TelegramCustomer(BaseModel):
    id: int
    venueId: int
    telegramUserId: str
    telegramUsername: Optional[str] = None
    firstName: Optional[str] = None
    lastName: Optional[str] = None
    phone: Optional[str] = None
    photoUrl: Optional[str] = None
    language: str
    chatId: str
    isRegistered: bool
    createdAt: datetime


class TelegramLinkInput(BaseModel):
    chatId: int


class TelegramBotInput(BaseModel):
    token: str = Field(min_length=20, max_length=100)


class TelegramBotStatus(BaseModel):
    connected: bool  # token kiritilgan
    working: bool = False  # Telegram xabarlarni shu serverga yuboryapti
    username: Optional[str] = None
    problem: Optional[str] = None


# --- Tariff / Subscription / Payment ---

class TariffPlan(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    monthlyPrice: float
    yearlyPrice: float
    maxProducts: Optional[int] = None
    maxStaff: Optional[int] = None
    featuresJson: Optional[str] = None
    vertical: str = "horeca"
    trialDays: Optional[int] = None
    isActive: bool
    createdAt: datetime


class TariffPlanInput(BaseModel):
    name: str
    description: Optional[str] = None
    monthlyPrice: float = 0
    yearlyPrice: float = 0
    maxProducts: Optional[int] = None
    maxStaff: Optional[int] = None
    featuresJson: Optional[str] = None
    vertical: str = "horeca"
    trialDays: Optional[int] = None
    isActive: bool = True


class VenueSubscriptionSchema(BaseModel):
    id: int
    venueId: int
    tariffPlanId: int
    startDate: datetime
    endDate: datetime
    status: str
    billingCycle: str
    autoRenew: bool
    createdAt: datetime
    updatedAt: datetime
    tariffPlan: Optional[TariffPlan] = None
    venueName: Optional[str] = None


class VenueSubscriptionInput(BaseModel):
    tariffPlanId: int
    billingCycle: str = "monthly"
    autoRenew: bool = True


class SubscriptionStatus(BaseModel):
    state: Literal["none", "active", "expiring", "grace", "closed"]
    endDate: Optional[datetime] = None
    closesAt: Optional[datetime] = None  # shu vaqtdan keyin faqat ko'rish mumkin
    isTrial: bool = False  # bepul sinov (demo) tarifi


class PaymentSchema(BaseModel):
    id: int
    venueId: int
    subscriptionId: Optional[int] = None
    amount: float
    currency: str
    status: str
    paymentMethod: Optional[str] = None
    billingCycle: str
    notes: Optional[str] = None
    paidAt: Optional[datetime] = None
    createdAt: datetime
    venueName: Optional[str] = None


class PaymentInput(BaseModel):
    venueId: int
    subscriptionId: Optional[int] = None
    amount: Money
    currency: str = "UZS"
    status: str = "paid"
    paymentMethod: Optional[str] = None
    billingCycle: str = "monthly"
    notes: Optional[str] = None
    paidAt: Optional[datetime] = None
    # Bo'sh bo'lsa: obuna tugagan yoki 7 kundan kam qolgan bo'lsa uzayadi
    extendSubscription: Optional[bool] = None


class OwnerDashboardStats(BaseModel):
    totalVenues: int
    totalMonthlyRevenue: float
    totalYearlyRevenue: float
    activeSubscriptions: int
    expiredSubscriptions: int
    recentPayments: list[PaymentSchema]
    latestVenues: list["VenueStat"]
    venueSubscriptions: list[VenueSubscriptionSchema]
    totalRevenue: float = 0
    paidCount: int = 0
    pendingCount: int = 0
    failedCount: int = 0
    dailyBreakdown: list[RevenueByDay] = []
    monthlyBreakdown: list[RevenueByMonth] = []
    yearlyBreakdown: list[RevenueByMonth] = []
    byVenue: list[RevenueByVenue] = []
    byTariff: list[RevenueByTariff] = []


class RevenueByMonth(BaseModel):
    year: int
    month: int
    total: float
    count: int


class RevenueByVenue(BaseModel):
    venueId: int
    venueName: str
    total: float
    count: int


class RevenueByTariff(BaseModel):
    tariffPlanId: int
    tariffName: str
    total: float
    count: int


class RevenueByDay(BaseModel):
    year: int
    month: int
    day: int
    total: float
    count: int


class OwnerReport(BaseModel):
    totalRevenue: float
    totalPayments: int
    paidCount: int
    pendingCount: int
    failedCount: int
    dailyBreakdown: list[RevenueByDay]
    monthlyBreakdown: list[RevenueByMonth]
    yearlyBreakdown: list[RevenueByMonth]
    byVenue: list[RevenueByVenue]
    byTariff: list[RevenueByTariff]


# --- Retail-specific schemas ---

class SupplierBase(BaseModel):
    name: str
    companyName: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None


class SupplierInput(SupplierBase):
    # Ta'minotchi telefon raqami va shu parol bilan o'z kabinetiga kiradi
    password: Optional[str] = None


class SupplierUpdate(BaseModel):
    name: Optional[str] = None
    companyName: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None
    isActive: Optional[bool] = None
    password: Optional[str] = None


class SupplierSchema(SupplierBase):
    id: int
    venueId: int
    isActive: bool
    hasLogin: bool = False
    # Akkaunt boshqa do'konlar bilan umumiy: parolini faqat ta'minotchining o'zi almashtiradi
    sharedLogin: bool = False
    createdAt: datetime


class PriceHistorySchema(BaseModel):
    id: int
    productId: int
    productName: Optional[str] = None
    oldPrice: float
    newPrice: float
    changedBy: Optional[int] = None
    changedByName: Optional[str] = None
    changedAt: datetime


class SupplierOrderItemInput(BaseModel):
    productId: int
    quantity: float = Field(gt=0)
    unitPrice: float = Field(ge=0)


class SupplierOrderItemSchema(BaseModel):
    id: int
    productId: Optional[int] = None
    productName: Optional[str] = None
    unit: Optional[str] = None
    unitSize: float = 1
    quantity: float
    unitPrice: float
    total: float
    barcode: Optional[str] = None
    expiryDate: Optional[date] = None


class SupplierOrderInput(BaseModel):
    supplierId: int
    notes: Optional[str] = None
    items: List[SupplierOrderItemInput] = Field(min_length=1)


class WaybillItemInput(BaseModel):
    productId: Optional[int] = None
    name: str = Field(min_length=1, max_length=300)
    unit: Optional[str] = Field(default=None, max_length=30)
    quantity: float = Field(gt=0, lt=1e10)
    unitPrice: float = Field(ge=0, lt=1e10)


class WaybillInput(BaseModel):
    number: Optional[str] = Field(default=None, max_length=40)
    docDate: date
    supplierId: Optional[int] = None
    fromName: str = Field(min_length=1, max_length=300)
    toName: str = Field(min_length=1, max_length=300)
    releasedBy: Optional[str] = Field(default=None, max_length=200)
    receivedBy: Optional[str] = Field(default=None, max_length=200)
    items: List[WaybillItemInput] = Field(min_length=1, max_length=200)


class WaybillSchema(BaseModel):
    id: int
    number: str
    docDate: date
    fromName: str
    toName: str
    releasedBy: Optional[str] = None
    receivedBy: Optional[str] = None


class WaybillDefaults(BaseModel):
    number: str
    toName: str
    receivedBy: str


class SupplierOrderSchema(BaseModel):
    id: int
    venueId: int
    supplierId: Optional[int] = None
    supplierName: Optional[str] = None
    status: str
    totalAmount: float
    notes: Optional[str] = None
    receivedAt: Optional[datetime] = None
    createdBy: Optional[int] = None
    createdAt: datetime
    items: List[SupplierOrderItemSchema] = []
    waybill: Optional[WaybillSchema] = None
    fromSupplier: bool = False
    cancelReason: Optional[str] = None


class SupplierOrderStatusUpdate(BaseModel):
    status: Literal["pending", "received", "cancelled"]
    reason: Optional[str] = Field(default=None, max_length=300)


class AcceptItemInput(BaseModel):
    itemId: int
    # Bo'sh bo'lsa yangi mahsulot ochiladi
    productId: Optional[int] = None
    category: Optional[str] = Field(default=None, max_length=100)
    price: float = Field(gt=0, lt=1e10)
    # 1 hujjat birligida nechta mahsulot birligi bor; birlik mos kelsa server o'zi biladi
    unitSize: Optional[float] = Field(default=None, gt=0, lt=1e6)
    # Ta'minotchi dona bilan qadoqni adashtirgan bo'lsa, tovar aslida kelgan birlik
    unit: Optional[str] = Field(default=None, max_length=40)


class AcceptWaybillInput(BaseModel):
    items: List[AcceptItemInput] = Field(min_length=1, max_length=200)


class SupplierShop(BaseModel):
    venueId: int
    name: str
    supplierName: str  # hujjatdagi "Kimdan"
    type: Optional[str] = None
    logoUrl: Optional[str] = None
    address: Optional[str] = None
    # Viloyat, tuman, mahalla
    area: Optional[str] = None
    phone: Optional[str] = None
    telegram: Optional[str] = None
    instagram: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class SupplierStats(BaseModel):
    """Yuk xatlari yig'indisi. Summalar aniq o'nlik matn; sent = accepted + pending + rejected."""
    sentCount: int = 0
    acceptedCount: int = 0
    pendingCount: int = 0
    rejectedCount: int = 0
    # Ta'minotchi o'zi qaytarib olganlari: boshqa hech bir ko'rsatkichga kirmaydi
    withdrawnCount: int = 0
    sent: str = "0"
    accepted: str = "0"
    pending: str = "0"
    rejected: str = "0"
    # Shu davrda yuk xati yuborilgan do'konlar
    shops: int = 0


class SupplierPoint(SupplierStats):
    date: str  # yil hisobotida YYYY-MM, oy hisobotida YYYY-MM-DD


class SupplierShopStats(SupplierStats):
    venueId: int
    name: str


class SupplierProductStats(BaseModel):
    name: str
    unit: Optional[str] = None
    quantity: str
    total: str


class SupplierReport(BaseModel):
    totals: SupplierStats
    points: List[SupplierPoint]
    byShop: List[SupplierShopStats]
    # Faqat do'kon qabul qilganlari, summasi bo'yicha
    products: List[SupplierProductStats]
    firstYear: int


class SupplierSent(BaseModel):
    unit: Optional[str] = None
    unitPrice: float
    quantity: float
    docDate: Optional[date] = None


class SupplierGoods(BaseModel):
    name: str
    unit: Optional[str] = None
    packUnit: Optional[str] = None
    packSize: float = 1
    barcode: Optional[str] = None
    # Do'konning mahsulotlar ro'yxatida bor
    inShop: bool = False
    # Ta'minotchining o'zi avval yuborganlari, oxirgisi oldinda
    sent: List[SupplierSent] = []


class SupplierWaybillItemInput(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    unit: str = Field(min_length=1, max_length=30)
    quantity: float = Field(gt=0, lt=1e10)
    unitPrice: float = Field(gt=0, lt=1e10)
    barcode: Optional[str] = Field(default=None, max_length=100)
    expiryDate: Optional[date] = None


class SupplierWaybillInput(BaseModel):
    docDate: date
    releasedBy: Optional[str] = Field(default=None, max_length=200)
    items: List[SupplierWaybillItemInput] = Field(min_length=1, max_length=200)


class InventoryBatchSchema(BaseModel):
    id: int
    venueId: int
    inventoryItemId: int
    inventoryItemName: Optional[str] = None
    batchNumber: Optional[str] = None
    quantity: float
    costPrice: float
    manufactureDate: Optional[str] = None
    expiryDate: Optional[str] = None
    supplierOrderId: Optional[int] = None
    createdAt: datetime


# ---------------------------------------------------------------------------
# Retail Sale Schemas

class RetailSaleItemInput(BaseModel):
    productId: int
    productName: str
    quantity: Quantity
    unitPrice: Money
    discountPct: Percent = 0

class RetailSaleInput(BaseModel):
    items: List[RetailSaleItemInput] = Field(min_length=1)
    customerId: Optional[int] = None
    paymentType: Literal["cash", "card", "transfer", "mixed"] = "cash"
    discountAmount: Money = 0
    # Yig'indisi savdo summasiga teng bo'lishi shart; naqddagi ortiqchasi qaytim deb hisoblanadi
    cashAmount: Money = 0
    cardAmount: Money = 0
    transferAmount: Money = 0
    debtAmount: Money = 0
    debtCustomerName: Optional[str] = None
    debtCustomerPhone: Optional[str] = None
    promoCode: Optional[str] = None
    notes: Optional[str] = None

class RetailSaleItem(BaseModel):
    id: int
    productId: int
    productName: str
    quantity: float
    unitPrice: float
    discountPct: float = 0
    total: float
    # Shu qatordan hozirgacha qaytarilgani
    returnedQuantity: float = 0
    returnedAmount: float = 0

class RetailReturnItem(BaseModel):
    itemId: int
    quantity: Quantity
    restock: bool = True  # False: yaroqsiz, omborga qaytmaydi

class RetailReturnInput(BaseModel):
    items: List[RetailReturnItem] = Field(min_length=1)
    method: Literal["cash", "card", "transfer"] = "cash"  # shu savdoning qarzi yopilgandan keyin qolgan pul uchun
    reason: str = Field(max_length=500)

class PromoCheck(BaseModel):
    code: str
    discountPercent: float
    discountAmount: float
    minOrder: float

class RetailSale(BaseModel):
    id: int
    venueId: int
    cashierId: Optional[int] = None
    cashierName: Optional[str] = None
    customerId: Optional[int] = None
    customerName: Optional[str] = None
    totalAmount: float
    discountAmount: float = 0
    promoCode: Optional[str] = None
    paymentType: str
    status: str
    cashAmount: float = 0
    cardAmount: float = 0
    transferAmount: float = 0
    debtAmount: float = 0
    debtCustomerName: Optional[str] = None
    debtCustomerPhone: Optional[str] = None
    notes: Optional[str] = None
    items: List[RetailSaleItem] = []
    # Vozvrat cheki bo'lsa, asl savdo raqami; summalari manfiy
    returnOf: Optional[int] = None
    createdAt: datetime

# ---------------------------------------------------------------------------
# AI Analytics Schemas
# ---------------------------------------------------------------------------

class VenueAdminInfo(BaseModel):
    name: str
    phone: Optional[str] = None


class VenueDetail(BaseModel):
    id: int
    name: str
    vertical: str
    type: str
    logoUrl: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    instagram: Optional[str] = None
    telegram: Optional[str] = None
    facebook: Optional[str] = None
    inn: Optional[str] = None
    region: Optional[str] = None
    district: Optional[str] = None
    mahalla: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    telegramBotConnected: bool = False  # tokenning o'zi maxfiy, qaytarilmaydi
    admins: list[VenueAdminInfo] = []
    createdAt: datetime


class PromoCodeOut(BaseModel):
    id: int
    code: str
    discountPercent: float
    discountAmount: float
    minOrder: float
    maxUses: int
    usedCount: int
    isActive: bool
    startDate: Optional[str] = None
    endDate: Optional[str] = None
    description: Optional[str] = None
    createdAt: datetime


class PromoCodeInput(BaseModel):
    code: str = Field("", max_length=30, description="Bo'sh bo'lsa, o'zi yasaladi")
    discountPercent: Percent = 0
    discountAmount: Money = 0
    minOrder: Money = 0
    maxUses: int = Field(0, ge=0, le=1_000_000_000, description="0: cheksiz")
    startDate: Optional[date] = None
    endDate: Optional[date] = None
    description: Optional[str] = None


# ---------------------------------------------------------------------------
# Do'kon mijozlarining onlayn buyurtmalari

class PublicShopProduct(BaseModel):
    id: int
    name: str
    category: str
    description: Optional[str] = None
    imageUrl: Optional[str] = None
    price: float
    unit: str
    isScale: bool
    inStock: bool
    packUnit: Optional[str] = None
    packSize: Optional[float] = None
    packPrice: Optional[float] = None


class PublicShop(BaseModel):
    id: int
    name: str
    cafe: bool
    logoUrl: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    products: List[PublicShopProduct]


class PublicShopOrderItem(BaseModel):
    productId: int
    quantity: float = Field(gt=0, lt=1e6)
    byPack: bool = False


class PublicShopOrderInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field(max_length=30)
    address: Optional[str] = Field(default=None, max_length=300)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    deliveryType: Literal["pickup", "delivery"] = "delivery"
    notes: Optional[str] = Field(default=None, max_length=300)
    items: List[PublicShopOrderItem] = Field(min_length=1, max_length=100)


class PublicShopOrderDone(BaseModel):
    id: int
    totalAmount: float


class PublicShopMyOrder(BaseModel):
    id: int
    status: str
    totalAmount: float
    createdAt: datetime
    items: List[CustomerOrderItem]


class PublicShopVisitor(BaseModel):
    """Botdan kirgan mijoz: Telegram imzosi bilan aniqlanadi."""
    name: str
    phone: Optional[str] = None
    address: Optional[str] = None
    orders: List[PublicShopMyOrder]


class CustomerOrderItem(BaseModel):
    name: str
    quantity: float
    unit: str
    price: float
    total: float


class CustomerOrder(BaseModel):
    id: int
    name: str
    phone: Optional[str] = None
    address: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    isNew: bool  # do'kondan birinchi marta buyurtma beryapti
    deliveryType: str
    notes: Optional[str] = None
    status: str
    source: str  # online — saytdan, telegram — botdan, phone — xodim yozib olgan
    courierName: Optional[str] = None
    totalAmount: float
    createdAt: datetime
    items: List[CustomerOrderItem]


class StaffOrderItem(PublicShopOrderItem):
    unitPrice: float = Field(ge=0, lt=1e10)  # tanlangan birlik (dona yoki qadoq) narxi


class StaffOrderInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field(max_length=30)
    address: Optional[str] = Field(default=None, max_length=300)
    deliveryType: Literal["pickup", "delivery"] = "delivery"
    notes: Optional[str] = Field(default=None, max_length=300)
    status: Literal["accepted", "ready"] = "accepted"
    items: List[StaffOrderItem] = Field(min_length=1, max_length=100)


class CustomerOrderStatus(BaseModel):
    status: Literal["accepted", "ready", "delivering", "delivered", "cancelled"]
    # Faqat topshirilganda kerak
    paymentType: Literal["cash", "card", "transfer"] = "cash"


class CafeWork(BaseModel):
    orders: int  # ofitsiant: to'langan buyurtmalari, oshpaz: pishirgan buyurtmalari
    total: str  # shu buyurtmalar summasi, aniq yozuvda (oshpazda "0")
    service: str = "0"  # shundan xizmat haqi
    byPayment: dict[str, str] = {}  # to'lov turi bo'yicha: dastavkachi qancha naqd olgani
    dishes: list[TopProduct]


class MyDelivery(BaseModel):
    id: int
    name: str
    address: Optional[str] = None
    totalAmount: float
    paymentType: str
    at: datetime


class MyIntake(BaseModel):
    productId: int
    name: str
    unit: str
    quantity: float
    isNew: bool  # yangi mahsulot kiritilgan; aks holda borining kirimi
    at: datetime


class MyWork(BaseModel):
    deliveries: List[MyDelivery]
    added: List[MyIntake]


def _store_link(host: str, store: str):
    """Bo'sh matn havolani o'chiradi. Bosh sahifaga faqat do'konning o'z manzili chiqadi."""
    def check(value: str | None) -> str | None:
        value = (value or "").strip()
        if value and not (value.startswith(f"https://{host}/") and not any(c.isspace() for c in value)):
            raise ValueError(tr("{0} havolasi https://{1}/ bilan boshlanishi kerak", store, host))
        return value or None
    return AfterValidator(check)


class AppLinks(BaseModel):
    googlePlay: Annotated[Optional[str], Field(max_length=500), _store_link("play.google.com", "Google Play")] = None
    appStore: Annotated[Optional[str], Field(max_length=500), _store_link("apps.apple.com", "App Store")] = None

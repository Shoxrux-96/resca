from __future__ import annotations

from datetime import date, datetime
from typing import Generic, List, Optional, Literal, Dict, Any, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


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
    username: str
    role: Literal["owner", "admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker", "supplier"]
    name: Optional[str] = None
    phone: Optional[str] = None
    venueId: Optional[int] = None
    venueName: Optional[str] = None
    createdAt: datetime


ALL_ROLES = Literal["owner", "admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "shop_worker"]


class UserInput(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: str
    name: Optional[str] = None
    phone: Optional[str] = None
    role: ALL_ROLES
    venueId: Optional[int] = None
    salary: Optional[float] = None


class UserUpdate(BaseModel):
    username: Optional[str] = Field(default=None, min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[ALL_ROLES] = None
    venueId: Optional[int] = None


class ChangePasswordInput(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=256)
    newPassword: str = Field(min_length=8, max_length=72)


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
    pass


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    price: Optional[float] = None
    costPrice: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    imageUrl: Optional[str] = None
    barcode: Optional[str] = None
    stock: Optional[float] = None
    unit: Optional[str] = None
    packUnit: Optional[str] = None
    packSize: Optional[float] = None
    packPrice: Optional[float] = None
    manufacturer: Optional[str] = None
    country: Optional[str] = None
    productionDate: Optional[str] = None
    lotNumber: Optional[str] = None
    expiryDate: Optional[str] = None
    isScale: Optional[bool] = None
    isAvailable: Optional[bool] = None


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
    quantity: int
    discountPct: Optional[float] = 0


class OrderItem(BaseModel):
    productId: int
    productName: str
    quantity: float
    unitPrice: float
    discountPct: Optional[float] = 0
    total: float


class PaymentSplit(BaseModel):
    cash: Optional[float] = 0
    card: Optional[float] = 0
    transfer: Optional[float] = 0
    debt: Optional[float] = 0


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
    items: List[OrderItemInput]


class Order(BaseModel):
    id: int
    venueId: int
    customerId: Optional[int] = None
    customerName: Optional[str] = None
    cashierId: Optional[int] = None
    cashierName: Optional[str] = None
    totalAmount: float
    discountAmount: float = 0
    promoCode: Optional[str] = None
    paymentType: Literal["cash", "card", "transfer", "debt"]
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
    quantity: int


class WaiterUser(BaseModel):
    id: int
    username: str
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    venueId: Optional[int] = None
    salary: Optional[float] = None
    createdAt: datetime


class CreateWaiterInput(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: str = Field(min_length=1, max_length=256)
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[Literal["admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]] = "waiter"
    salary: Optional[float] = None


class UpdateWaiterInput(BaseModel):
    username: Optional[str] = Field(default=None, min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[Literal["admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]] = None
    salary: Optional[float] = None


class CreateOpenOrderItemInput(BaseModel):
    productId: int
    quantity: int
    discountPct: Optional[float] = 0


class CreateOpenOrderInput(BaseModel):
    tableId: Optional[int] = None
    tableNumber: Optional[int] = None
    roomId: Optional[int] = None
    roomName: Optional[str] = None
    items: List[CreateOpenOrderItemInput]
    notes: Optional[str] = None


class UpdateOpenOrderInput(BaseModel):
    items: List[CreateOpenOrderItemInput]
    notes: Optional[str] = None
    waiterClosed: Optional[bool] = None


class PayOpenOrderInput(BaseModel):
    paymentType: Literal["cash", "card", "transfer", "debt"]
    paymentSplit: Optional[Dict[str, float]] = None
    customerId: Optional[int] = None
    notes: Optional[str] = None
    items: Optional[List[CreateOpenOrderItemInput]] = None
    tableId: Optional[int] = None  # agar berilsa, shu stoldagi barcha yopiq buyurtmalarni birlashtirib to'lash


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
    amount: float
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


class TopProduct(BaseModel):
    productId: int
    productName: str
    totalSold: float
    unit: Optional[str] = None
    revenue: float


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


class InventoryItemInput(InventoryItemBase):
    pass


class InventoryItemUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    itemType: Optional[str] = None
    imageUrl: Optional[str] = None
    unit: Optional[str] = None
    packUnit: Optional[str] = None
    packSize: Optional[float] = None
    quantity: Optional[float] = None
    minQuantity: Optional[float] = None
    costPrice: Optional[float] = None
    sellPrice: Optional[float] = None
    barcode: Optional[str] = None
    expiryDate: Optional[str] = None
    supplierId: Optional[int] = None


class InventoryItem(InventoryItemBase):
    id: int
    venueId: int
    createdAt: datetime


class InventoryTransactionInput(BaseModel):
    itemId: int
    type: Literal["in", "out"]
    quantity: float
    note: Optional[str] = None


class InventoryTransaction(BaseModel):
    id: int
    venueId: int
    itemId: int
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
    quantity: float  # bitta taom uchun ketadigan miqdor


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
    inventoryLowAlert: Optional[bool] = None
    barcodeRequired: Optional[bool] = None
    expiryTracking: Optional[bool] = None
    supplierManagement: Optional[bool] = None
    priceHistoryEnabled: Optional[bool] = None


# --- Expenses (Xarajatlar) ---

class ExpenseInput(BaseModel):
    category: str
    amount: float
    description: Optional[str] = None
    date: Optional[str] = None  # ISO date string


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
    periodLabel: str


class FinanceChartPoint(BaseModel):
    label: str
    revenue: float
    expenses: float
    profit: float


# --- Web Push Notifications ---

class PushSubscriptionInput(BaseModel):
    endpoint: str
    keys: Dict[str, str]  # {p256dh, auth}
    userAgent: Optional[str] = None


class VapidPublicKeyResponse(BaseModel):
    publicKey: str


# --- Online Orders (Telegram WebApp) ---

class OnlineOrderItem(BaseModel):
    productId: int
    name: str
    quantity: int
    price: float
    imageUrl: Optional[str] = None


class OnlineOrderInput(BaseModel):
    customerName: str
    customerPhone: Optional[str] = None
    customerAddress: Optional[str] = None
    telegramUserId: Optional[str] = None
    telegramUsername: Optional[str] = None
    deliveryType: Literal["pickup", "delivery"] = "pickup"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    items: List[OnlineOrderItem]
    notes: Optional[str] = None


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
    amount: float
    currency: str = "UZS"
    status: str = "paid"
    paymentMethod: Optional[str] = None
    billingCycle: str = "monthly"
    notes: Optional[str] = None
    paidAt: Optional[datetime] = None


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
    quantity: float = Field(ge=0)
    unitPrice: float
    discountPct: float = 0

class RetailSaleInput(BaseModel):
    items: List[RetailSaleItemInput]
    customerId: Optional[int] = None
    paymentType: str = "cash"
    discountAmount: float = 0
    cashAmount: float = 0
    cardAmount: float = 0
    transferAmount: float = 0
    debtAmount: float = 0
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
    createdAt: datetime

# ---------------------------------------------------------------------------
# AI Analytics Schemas
# ---------------------------------------------------------------------------

class VenueAdminInfo(BaseModel):
    name: str
    username: str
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
    code: str
    discountPercent: float = 0
    discountAmount: float = 0
    minOrder: float = 0
    maxUses: int = 0
    startDate: Optional[str] = None
    endDate: Optional[str] = None
    description: Optional[str] = None


# ---------------------------------------------------------------------------
# Do'kon mijozlarining onlayn buyurtmalari

class PublicShopProduct(BaseModel):
    id: int
    name: str
    category: str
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
    source: str  # online — mijoz o'zi bergan, phone — xodim yozib olgan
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

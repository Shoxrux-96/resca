from __future__ import annotations

from datetime import datetime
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
    role: Literal["owner", "admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "shop_worker"]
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


class UserUpdate(BaseModel):
    username: Optional[str] = Field(default=None, min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[ALL_ROLES] = None
    venueId: Optional[int] = None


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
    stock: Optional[int] = None
    unit: Optional[str] = "dona"
    packUnit: Optional[str] = None
    packSize: Optional[float] = 1
    expiryDate: Optional[str] = None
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
    stock: Optional[int] = None
    unit: Optional[str] = None
    packUnit: Optional[str] = None
    packSize: Optional[float] = None
    expiryDate: Optional[str] = None
    isAvailable: Optional[bool] = None


class Product(ProductBase):
    id: int
    venueId: int
    createdAt: datetime


class CustomerBase(BaseModel):
    name: str
    phone: Optional[str] = None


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
    quantity: int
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
    notes: Optional[str] = None


class OrderInput(OrderBase):
    items: List[OrderItemInput]


class Order(BaseModel):
    id: int
    venueId: int
    customerId: Optional[int] = None
    customerName: Optional[str] = None
    totalAmount: float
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
    createdAt: datetime


class CreateWaiterInput(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: str = Field(min_length=1, max_length=256)
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[Literal["admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]] = "waiter"


class UpdateWaiterInput(BaseModel):
    username: Optional[str] = Field(default=None, min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[Literal["admin", "kassir", "waiter", "oshpaz", "dastavkachi", "shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker"]] = None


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
    totalSold: int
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
    pass


class SupplierUpdate(BaseModel):
    name: Optional[str] = None
    companyName: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None
    isActive: Optional[bool] = None


class SupplierSchema(SupplierBase):
    id: int
    venueId: int
    isActive: bool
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
    inventoryItemId: int
    quantity: float
    unitPrice: float


class SupplierOrderItemSchema(BaseModel):
    id: int
    inventoryItemId: int
    inventoryItemName: Optional[str] = None
    quantity: float
    unitPrice: float
    total: float


class SupplierOrderInput(BaseModel):
    supplierId: int
    notes: Optional[str] = None
    items: List[SupplierOrderItemInput]


class SupplierOrderSchema(BaseModel):
    id: int
    venueId: int
    supplierId: int
    supplierName: Optional[str] = None
    status: str
    totalAmount: float
    notes: Optional[str] = None
    receivedAt: Optional[datetime] = None
    createdBy: Optional[int] = None
    createdAt: datetime
    items: List[SupplierOrderItemSchema] = []


class SupplierOrderStatusUpdate(BaseModel):
    status: Literal["pending", "received", "cancelled"]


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
# AI Analytics Schemas
# ---------------------------------------------------------------------------

class AiForecastDay(BaseModel):
    date: str
    predictedTotal: float
    predictedCount: int


class AiSalesForecast(BaseModel):
    historicalDays: int
    avgDailySales: float
    avgDailyOrders: float
    weekGrowthPct: float
    trend: Literal["up", "down", "stable"]
    nextWeekForecast: float
    forecast: List[AiForecastDay]
    history: List[Dict[str, Any]]


class AiSmartReport(BaseModel):
    period: Literal["daily", "weekly", "monthly"]
    label: str
    totalRevenue: float
    orderCount: int
    avgCheck: float
    paymentBreakdown: Dict[str, float]
    topProducts: List[Dict[str, Any]]
    bottomProducts: List[Dict[str, Any]]
    recommendations: List[str]


class AiProductPrediction(BaseModel):
    productId: int
    productName: str
    firstHalfQty: float
    secondHalfQty: float
    growthPct: float
    category: Literal["talab_yuqori", "talab_past", "stabil"]
    prediction: str
    stockStatus: Optional[str] = None


class AiDemandPrediction(BaseModel):
    analyzedDays: int
    totalProducts: int
    highDemandCount: int
    lowStockCount: int
    predictions: List[AiProductPrediction]
    alerts: Dict[str, List[AiProductPrediction]]


class AiInventoryItem(BaseModel):
    id: int
    name: str
    category: str
    unit: str
    currentQty: float
    minQty: float
    optimalMinQty: float
    monthlyUsage: float
    dailyUsage: float
    daysLeft: Optional[int] = None
    status: Literal["tugagan", "kritik", "ogohlantirish", "yaxshi"]
    suggestedOrderQty: float
    expiryDate: Optional[str] = None
    daysToExpiry: Optional[int] = None
    expiryAlert: Optional[bool] = None


class AiOrderSuggestion(BaseModel):
    itemId: int
    name: str
    unit: str
    suggestedQty: float
    reason: str


class AiInventoryAnalysis(BaseModel):
    totalItems: int
    criticalCount: int
    orderSuggestionsCount: int
    recommendations: List[str]
    items: List[AiInventoryItem]
    criticalAlerts: List[AiInventoryItem]
    orderSuggestions: List[AiOrderSuggestion]


class AiRecipeIngredient(BaseModel):
    name: str
    required: float
    available: float
    unit: str
    sufficient: bool
    portionsAvailable: Optional[int] = None


class AiRecipeSuggestion(BaseModel):
    productId: int
    productName: str
    category: str
    price: float
    canMake: bool
    maxPortions: int
    ingredients: List[AiRecipeIngredient]


class AiRecipeAnalysis(BaseModel):
    totalRecipes: int
    canMakeCount: int
    cannotMakeCount: int
    recommendations: List[str]
    suggestions: List[AiRecipeSuggestion]


class AiFeatures(BaseModel):
    salesForecast: bool = True
    smartReports: bool = True
    demandPrediction: bool = True
    inventoryAi: bool = True
    recipeAi: bool = True


class AiDashboard(BaseModel):
    salesTrend: Literal["up", "down", "stable"]
    weekGrowthPct: float
    avgDailySales: float
    avgDailyOrders: float
    inventoryCritical: int
    last7Days: List[Dict[str, Any]]
    features: AiFeatures

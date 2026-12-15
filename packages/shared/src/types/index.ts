// ============================================
// Colombian Address Structure
// ============================================

export interface ColombianAddress {
	streetAddress: string; // e.g., "Calle 160A # 7G-16"
	neighborhood: string; // e.g., "Usaquén" (Barrio)
	city: string; // e.g., "Bogotá"
	department: string; // e.g., "Bogotá D.C." (32 departments + Bogotá D.C.)
	postalCode?: string; // e.g., "110131" (6 digits, optional)
}

// ============================================
// User (Customer) Types
// ============================================

export interface User {
	id: string; // UUID
	name: string;
	phone: string;
	email: string | null;
	address: ColombianAddress;
	createdAt: string;
	updatedAt: string;
}

// Customer data for order creation (subset of User)
export interface CustomerInfo {
	name: string;
	phone: string;
	email?: string;
	address: ColombianAddress;
}

// ============================================
// Ingredient types
// ============================================

export type IngredientCategory = 'protein' | 'base' | 'vegetable' | 'topping' | 'dressing';

export interface Ingredient {
	id: number;
	name: string;
	nameEs: string;
	nameEn: string;
	category: IngredientCategory;
	caloriesPer100g: number;
	proteinGPer100g: number;
	carbsGPer100g: number;
	fatGPer100g: number;
	fiberGPer100g: number | null;
	available: boolean;
	displayOrder: number | null;
	pricePerG: number;
	imageUrl?: string | null;
}

export interface MenuIngredientItem {
	ingredientId: number;
	ingredientName: string;
	ingredientNameEs: string;
	ingredientNameEn: string;
	quantityGrams: number;
	sequenceOrder: number;
	caloriesPer100g: number;
	proteinGPer100g: number;
	carbsGPer100g: number;
	fatGPer100g: number;
	fiberGPer100g: number | null;
	pricePerG: number;
}

export interface Menu {
	id: number;
	nameEs: string;
	nameEn: string;
	descriptionEs: string;
	descriptionEn: string;
	bowlSize: BowlSize;
	active: boolean;
	displayOrder: number | null;
	imageUrl?: string | null;
	ingredients: MenuIngredientItem[];
}

// Bowl size options (in grams)
export type BowlSize = 250 | 450 | 600;
export type BowlSizePrice = 1200 | 1300 | 1400; //Bowl packaging prices in COP

export const BOWL_SIZES: readonly BowlSize[] = [250, 450, 600] as const;
export const BOWL_SIZE_PRICES: readonly BowlSizePrice[] = [1200, 1300, 1400] as const;

// Flat surcharge (COP) added to a bowl when the customer opts to include cutlery.
export const CUTLERY_PRICE = 300;

// Checkout limits, enforced by the server and mirrored by the cart.
export const MAX_BOWL_QUANTITY = 10; // copies of one bowl
export const MAX_CART_BOWLS = 10; // different bowls in one cart

/**
 * Round a COP amount to the nearest 100, since 100 is the smallest coin in
 * Colombian currency. The one copy client and server both price with.
 */
export function roundToNearestCoin(amount: number): number {
	return Math.round(amount / 100) * 100;
}

/**
 * Grams that count toward bowl capacity: sauces (`dressing`) ride on top and
 * don't fill the bowl, though they are still priced and weighed on the label.
 */
export function capacityWeightG(items: { category: string; quantityGrams: number }[]): number {
	return items.reduce(
		(sum, item) => (item.category === 'dressing' ? sum : sum + item.quantityGrams),
		0
	);
}

// Order types
export type OrderStatus =
	| 'pending'
	| 'queued'
	| 'assigned'
	| 'preparing'
	| 'ready'
	| 'completed'
	| 'cancelled'
	| 'failed';

export interface OrderItem {
	id: number;
	orderId: number;
	ingredientId: number;
	quantityGrams: number;
	sequenceOrder: number;
}

export interface Order {
	id: number;
	userId: string; // UUID reference to User
	bowlSize: BowlSize;
	status: OrderStatus;
	includeCutlery: boolean;
	totalCalories: number | null;
	totalProteinG: number | null;
	totalCarbsG: number | null;
	totalFatG: number | null;
	totalFiberG: number | null;
	totalWeightG: number | null;
	createdAt: string;
	assignedAt: string | null;
	startedAt: string | null;
	completedAt: string | null;
	totalPrice: number;
}

// Nutritional summary
export interface NutritionalSummary {
	calories: number;
	proteinG: number;
	carbsG: number;
	fatG: number;
	fiberG: number;
	totalWeightG: number;
	totalPrice: number;
}

// Bowl builder types (client-side)
export interface SelectedIngredient {
	ingredient: Ingredient;
	quantityGrams: number;
}

export interface BowlConfiguration {
	bowlSize: BowlSize;
	customer: CustomerInfo;
	selectedIngredients: SelectedIngredient[];
}

// ============================================
// Admin API Types
// ============================================

// Pagination parameters for listing orders
export interface ListOrdersParams {
	status?: OrderStatus | 'all';
	limit?: number;
	offset?: number;
}

// Admin order item with category info
export interface AdminOrderItem {
	ingredientName: string;
	ingredientNameEs: string;
	ingredientNameEn: string;
	ingredientCategory: IngredientCategory;
	quantityGrams: number;
	sequenceOrder: number;
}

// Admin order view with user details
export interface AdminOrder {
	id: number;
	/** The checkout's AG-#### number; null for orders placed before checkout existed. */
	orderNumber: number | null;
	bowlSize: number;
	includeCutlery: boolean;
	/** Coupon used on the checkout, shown on every bowl of it; null without one. */
	couponCode: string | null;
	user: {
		id: string;
		name: string;
		phone: string;
		email: string | null;
		address: ColombianAddress;
	};
	deliveryInstructions?: string | null;
	status: string;
	items: AdminOrderItem[];
	totalWeightG: number;
	totalCalories: number;
	totalProteinG: number;
	totalCarbsG: number;
	totalFatG: number;
	totalFiberG: number;
	totalPrice: number;
	/** Checkout delivery fee on the checkout's first bowl, 0 on the rest; null without a checkout. */
	deliveryFee: number | null;
	/** Checkout discount, split like deliveryFee. */
	discount: number | null;
	/** What to charge for this bowl: totalPrice + deliveryFee - discount. Sums to checkout.total. */
	amountDue: number;
	/** Set for pickup checkouts; date is YYYY-MM-DD. */
	pickup: { name: string; location: string; date: string } | null;
	createdAt: string;
	assignedAt: string | null;
	startedAt: string | null;
	completedAt: string | null;
}

// Paginated orders response
export interface PaginatedOrdersResponse {
	orders: AdminOrder[];
	total: number;
	limit: number;
	offset: number;
}

// ============================================
// User Check API Types
// ============================================

export interface CheckPhoneResponse {
	exists: boolean;
	user?: {
		name: string;
		email: string | null;
		address: ColombianAddress | null;
	};
}

// ============================================
// Checkout API Types
// ============================================

export interface CheckoutBowl {
	bowlSize: BowlSize;
	items: Array<{ ingredientId: number; quantityGrams: number }>;
	includeCutlery: boolean;
	quantity: number;
}

/** POST /api/checkout/quote — prices a cart. No writes. */
export interface CheckoutQuoteRequest {
	/** Home delivery: free-form Bogotá address, e.g. "Calle 125 # 18A-05, Apto 302". Exactly one of address | pickupPointId. */
	address?: string;
	/** Campus pickup. */
	pickupPointId?: number;
	bowls: CheckoutBowl[];
	couponCode?: string;
	/** Needed for first-purchase-only coupons. */
	phone?: string;
}

export interface AppliedCoupon {
	code: string;
	type: CouponType;
	value: number | null;
}

/**
 * All amounts in COP, each a multiple of 100.
 * total = subtotal + deliveryFee - discount + serviceFee
 */
export interface CheckoutQuote {
	subtotal: number;
	deliveryFee: number;
	discount: number;
	serviceFee: number;
	total: number;
	/** The total without the coupon (service fee recomputed), shown struck through. */
	totalBeforeDiscount: number;
	coupon: AppliedCoupon | null;
	/** Set when a couponCode was sent and did not apply. */
	couponRejection: { reason: CouponRejection; minBowls?: number } | null;
	/** YYYY-MM-DD pickup day (Bogotá) for pickup carts; null for delivery. */
	pickupDate: string | null;
}

/** POST /api/checkout — creates the checkout + its orders. */
export interface CreateCheckoutRequest extends CheckoutQuoteRequest {
	/** Client-generated UUID. Retrying with the same id returns the existing checkout. */
	checkoutId: string;
	customer: { name: string; phone: string };
	deliveryInstructions?: string;
}

export interface CreateCheckoutResponse {
	checkoutId: string;
	/** Shown as AG-#### */
	orderNumber: number;
}

/** No in-app payment yet: every checkout is `not_required`. */
export type PaymentStatus = 'not_required';

/** GET /api/checkout/{id} */
export interface CheckoutStatusResponse {
	checkoutId: string;
	orderNumber: number;
	paymentStatus: PaymentStatus;
	total: number;
	/** Set for pickup checkouts; date is YYYY-MM-DD. */
	pickup: { name: string; location: string; hours: string; date: string } | null;
}

// ============================================
// Pickup Point API Types
// ============================================

/** GET /api/pickup-points returns all of them, inactive included. */
export interface PickupPoint {
	id: number;
	name: string;
	location: string;
	/** Free text shown as-is, e.g. "Lunes a viernes, 12pm – 2pm". */
	hours: string;
	active: boolean;
	displayOrder: number | null;
}

/** POST /api/pickup-points body; PATCH /api/pickup-points/{id} takes Partial<PickupPointInput>. */
export type PickupPointInput = Omit<PickupPoint, 'id'>;

// ============================================
// Coupon API Types
// ============================================

/** Benefit types the backend can price. */
export type CouponType = 'percent' | 'fixed' | 'free_shipping';

/** Why a code did not apply; maps to `coupon.reason.*` in i18n. */
export type CouponRejection =
	| 'not_found'
	| 'inactive'
	| 'not_started'
	| 'expired'
	| 'budget_exhausted'
	| 'not_first_purchase'
	| 'min_bowls'
	| 'pickup_free_shipping';

export interface CouponRecord {
	id: number;
	code: string;
	campaignName: string;
	description: string | null;
	type: CouponType;
	value: number | null;
	startsAt: string;
	endsAt: string;
	budgetTotal: number;
	budgetRemaining: number;
	minBowls: number;
	firstPurchaseOnly: boolean;
	active: boolean;
	createdAt: string;
	/** Checkouts that used this coupon. */
	redemptions: number;
}

export interface CouponsResponse {
	coupons: CouponRecord[];
	count: number;
}

export interface CreateCouponRequest {
	code: string;
	campaignName: string;
	description?: string;
	type: CouponType;
	value?: number;
	startsAt: string;
	endsAt: string;
	budgetTotal: number;
	minBowls: number;
	firstPurchaseOnly: boolean;
	active: boolean;
}

/**
 * PATCH /api/coupons/{id} — any subset of the fields. `code`, `type` and `value`
 * are locked (409 coupon_in_use) once the coupon has redemptions.
 */
export type UpdateCouponRequest = Partial<
	Omit<CreateCouponRequest, 'description' | 'value'> & {
		description: string | null;
		value: number | null;
	}
>;

// ============================================
// Store hours (ENG-117)
// ============================================

/** Bogotá-local opening ranges per weekday, keyed "0" (Sunday) – "6". At most two ranges a day; [] or a missing day = closed. */
export type WeeklyHours = Record<string, [string, string][]>;

/** GET /api/config. PUT /api/config (admin) takes Partial of the writable fields. */
export interface StoreConfigResponse {
	ordersPaused: boolean;
	weeklyHours: WeeklyHours;
	/** Temporary closure (ENG-175). Empty/null message = default i18n text. */
	closureMessage: string | null;
	/** Bogotá dates YYYY-MM-DD, both inclusive, both optional. */
	closedFrom: string | null;
	closedUntil: string | null;
}

const WEEKDAY: [string, string][] = [
	['09:30', '15:00'],
	['17:00', '19:30']
];
const WEEKEND: [string, string][] = [['11:00', '16:00']];

/** Used until an admin saves hours. */
export const DEFAULT_WEEKLY_HOURS: WeeklyHours = {
	'0': WEEKEND,
	'1': WEEKDAY,
	'2': WEEKDAY,
	'3': WEEKDAY,
	'4': WEEKDAY,
	'5': WEEKDAY,
	'6': WEEKEND
};

const BOGOTA_OFFSET_MS = 5 * 60 * 60 * 1000; // UTC-5, no DST

/** Bogotá wall clock for `now`, read with getUTC* methods. */
export const bogotaTime = (now: Date) => new Date(now.getTime() - BOGOTA_OFFSET_MS);

/** Whether `now` falls inside a range for its Bogotá weekday. Start inclusive, end exclusive. Holidays ignored. */
export function isOpenAt(now: Date, hours: WeeklyHours): boolean {
	const bogota = bogotaTime(now);
	const hhmm = bogota.toISOString().slice(11, 16);
	return (hours[bogota.getUTCDay()] ?? []).some(([start, end]) => start <= hhmm && hhmm < end);
}

/** Bogotá calendar date of `now`, YYYY-MM-DD. */
export const bogotaDate = (now: Date) => bogotaTime(now).toISOString().slice(0, 10);

type Closure = Pick<StoreConfigResponse, 'ordersPaused' | 'closedFrom' | 'closedUntil'>;

/** ENG-175: closed iff paused and today (Bogotá) is inside the optional inclusive date range. */
export function isClosedOn(now: Date, c: Closure): boolean {
	const today = bogotaDate(now);
	return (
		c.ordersPaused &&
		(!c.closedFrom || today >= c.closedFrom) &&
		(!c.closedUntil || today <= c.closedUntil)
	);
}

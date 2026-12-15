/**
 * Checkout API Handlers
 * POST /api/checkout/quote - price a cart (no writes)
 * POST /api/checkout       - create the checkout + its orders
 * GET  /api/checkout/{id}  - checkout status
 *
 * No in-app payment yet: orders go straight to `pending` (the kitchen queue)
 * and the checkout is `not_required`.
 */

import type { APIGatewayProxyHandler, APIGatewayProxyResult } from 'aws-lambda';
import { Prisma, type Coupon } from '@prisma/client';
import { z } from 'zod';
import {
	capacityWeightG,
	isClosedOn,
	isOpenAt,
	MAX_BOWL_QUANTITY,
	MAX_CART_BOWLS,
	type CheckoutQuote,
	type CheckoutStatusResponse,
	type CouponType,
	type CreateCheckoutResponse,
	type PaymentStatus
} from '@aristaeus/shared';
import prisma from '../lib/db.js';
import {
	success,
	created,
	badRequest,
	conflict,
	notFound,
	serverError,
	serviceUnavailable
} from '../lib/response.js';
import { priceBowl, computeTotals } from '../lib/pricing.js';
import { getDeliveryFee } from '../lib/delivery/estimate.js';
import { evaluateCoupon, reserveBudget } from '../lib/coupons.js';
import { readStoreConfig } from './config.js';
import { nextPickupDate, toDateString } from '../lib/pickup.js';

const MIN_QUANTITY_GRAMS = 5;

/** Normalized to the 10 local digits, so +573001234567 and 3001234567 are one user. */
const phoneSchema = z
	.string()
	.regex(/^(\+57)?[0-9]{10}$/, 'Invalid Colombian phone format. Use +57XXXXXXXXXX or 10 digits')
	.transform((phone) => phone.slice(-10));

const bowlSchema = z.object({
	bowlSize: z.union([z.literal(250), z.literal(450), z.literal(600)]),
	items: z
		.array(
			z.object({
				ingredientId: z.number().int().positive(),
				quantityGrams: z.number().min(MIN_QUANTITY_GRAMS)
			})
		)
		.min(1, 'A bowl must contain at least one item'),
	includeCutlery: z.boolean(),
	quantity: z.number().int().min(1).max(MAX_BOWL_QUANTITY)
});

const cartSchema = z.object({
	address: z.string().trim().min(5).max(200).optional(),
	pickupPointId: z.number().int().positive().optional(),
	bowls: z.array(bowlSchema).min(1).max(MAX_CART_BOWLS),
	couponCode: z.string().max(40).optional(),
	phone: phoneSchema.optional()
});

/** Home delivery (address) or campus pickup (pickupPointId), never both. */
const oneDestination = (cart: { address?: string; pickupPointId?: number }) =>
	(cart.address === undefined) !== (cart.pickupPointId === undefined);
const destinationError = { message: 'Send exactly one of address or pickupPointId' };

const quoteSchema = cartSchema.refine(oneDestination, destinationError);

const createSchema = cartSchema
	.extend({
		checkoutId: z.string().uuid(),
		customer: z.object({ name: z.string().trim().min(1).max(100), phone: phoneSchema }),
		deliveryInstructions: z.string().max(500).optional()
	})
	.refine(oneDestination, destinationError);

type Cart = z.infer<typeof cartSchema>;

/** Checkout takes a free-form Bogotá address; the structured fields get these. */
const BOGOTA = { neighborhood: 'Bogotá', city: 'Bogotá', department: 'Bogotá D.C.' };

class BudgetTaken extends Error {}

/**
 * Price a cart exactly as it will be charged. Returns an error response when
 * it cannot be priced (bad ingredients, overweight bowl).
 */
async function priceCart(cart: Cart, phone: string | undefined) {
	const ids = [...new Set(cart.bowls.flatMap((bowl) => bowl.items.map((i) => i.ingredientId)))];
	const ingredients = await prisma.ingredient.findMany({
		where: { id: { in: ids }, available: true }
	});
	if (ingredients.length !== ids.length) {
		const found = new Set(ingredients.map((i) => i.id));
		return badRequest(
			`Ingredients not found or unavailable: ${ids.filter((id) => !found.has(id)).join(', ')}`
		);
	}
	const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));

	const bowls = cart.bowls.map((bowl) => ({ bowl, ...priceBowl(bowl, ingredientMap) }));
	const capacityOf = (bowl: Cart['bowls'][number]) =>
		capacityWeightG(
			bowl.items.map((i) => ({
				category: ingredientMap.get(i.ingredientId)!.category,
				quantityGrams: i.quantityGrams
			}))
		);
	const overweight = bowls.find((b) => capacityOf(b.bowl) > b.bowl.bowlSize);
	if (overweight) {
		return badRequest(
			`Bowl contents without sauces (${capacityOf(overweight.bowl)}g) exceed bowl capacity (${overweight.bowl.bowlSize}g)`
		);
	}
	const subtotal = bowls.reduce((sum, b) => sum + b.unitPrice * b.bowl.quantity, 0);

	let pickupPointId: number | null = null;
	let pickupDate: string | null = null;
	if (cart.pickupPointId !== undefined) {
		const point = await prisma.pickupPoint.findUnique({ where: { id: cart.pickupPointId } });
		if (!point?.active) return badRequest('Pickup point not available');
		pickupPointId = point.id;
		pickupDate = nextPickupDate(new Date());
	}

	const deliveryFee = cart.address === undefined ? 0 : await getDeliveryFee(cart.address);

	let coupon: Coupon | null = null;
	let discount = 0;
	let couponRejection: CheckoutQuote['couponRejection'] = null;
	if (cart.couponCode?.trim()) {
		const evaluation = await evaluateCoupon(cart.couponCode, {
			bowlCount: cart.bowls.reduce((sum, bowl) => sum + bowl.quantity, 0),
			subtotal,
			deliveryFee,
			phone
		});
		if (!evaluation.ok) {
			couponRejection = { reason: evaluation.reason, minBowls: evaluation.minBowls };
		} else if (pickupPointId !== null && evaluation.coupon.type === 'free_shipping') {
			couponRejection = { reason: 'pickup_free_shipping' };
		} else {
			({ coupon, discount } = evaluation);
		}
	}

	const { serviceFee, total } = computeTotals(subtotal, deliveryFee, discount);
	const quote: CheckoutQuote = {
		subtotal,
		deliveryFee,
		discount,
		serviceFee,
		total,
		totalBeforeDiscount: computeTotals(subtotal, deliveryFee, 0).total,
		coupon: coupon && {
			code: coupon.code,
			type: coupon.type as CouponType,
			value: coupon.value?.toNumber() ?? null
		},
		couponRejection,
		pickupDate
	};
	return { quote, coupon, bowls, pickupPointId };
}

const isResponse = (value: object): value is APIGatewayProxyResult => 'statusCode' in value;

/** 200 with the original response when the checkout already exists, so a retry is harmless. */
async function existingCheckout(id: string) {
	const checkout = await prisma.checkout.findUnique({ where: { id } });
	if (!checkout) return null;
	const response: CreateCheckoutResponse = {
		checkoutId: checkout.id,
		orderNumber: checkout.orderNumber
	};
	return success(response);
}

/**
 * POST /api/checkout/quote
 * Body: CheckoutQuoteRequest -> CheckoutQuote. A rejected coupon is still 200.
 */
export const quoteCheckout: APIGatewayProxyHandler = async (event) => {
	try {
		if (!event.body) return badRequest('Request body is required');

		const parseResult = quoteSchema.safeParse(JSON.parse(event.body));
		if (!parseResult.success) return badRequest('Validation failed', parseResult.error.flatten());

		const priced = await priceCart(parseResult.data, parseResult.data.phone);
		if (isResponse(priced)) return priced;

		return success(priced.quote);
	} catch (error) {
		console.error('Error quoting checkout:', error);
		return serverError('Failed to quote checkout');
	}
};

/**
 * POST /api/checkout
 * Body: CreateCheckoutRequest -> 201 CreateCheckoutResponse
 * A retried checkoutId gets 200 and the original response, without re-pricing.
 */
export const createCheckout: APIGatewayProxyHandler = async (event) => {
	try {
		if (!event.body) return badRequest('Request body is required');

		const parseResult = createSchema.safeParse(JSON.parse(event.body));
		if (!parseResult.success) return badRequest('Validation failed', parseResult.error.flatten());
		const { checkoutId, customer, address, deliveryInstructions } = parseResult.data;

		const replay = await existingCheckout(checkoutId);
		if (replay) return replay;

		// A manual close blocks everything; outside hours blocks delivery only (pickup
		// orders any time). Fail open — if the config read throws, log and carry on.
		try {
			const storeConfig = await readStoreConfig();
			if (isClosedOn(new Date(), storeConfig)) return serviceUnavailable('ordersPaused');
			if (address !== undefined && !isOpenAt(new Date(), storeConfig.weeklyHours))
				return serviceUnavailable('storeClosed');
		} catch (configError) {
			console.error('Error reading store config (failing open):', configError);
		}

		const priced = await priceCart(parseResult.data, customer.phone);
		if (isResponse(priced)) return priced;
		const { quote, coupon, bowls, pickupPointId } = priced;
		if (quote.couponRejection) return conflict('coupon_rejected', quote.couponRejection);

		let checkout;
		try {
			checkout = await prisma.$transaction(
				async (tx) => {
					// Returning customers keep their stored name.
					let user = await tx.user.findUnique({ where: { phone: customer.phone } });
					if (!user) {
						user = await tx.user.create({ data: { name: customer.name, phone: customer.phone } });
					}

					let savedAddress = null;
					if (address !== undefined) {
						const addressFields = { userId: user.id, streetAddress: address, ...BOGOTA };
						savedAddress = await tx.address.findFirst({
							where: { ...addressFields, postalCode: null }
						});
						if (!savedAddress) savedAddress = await tx.address.create({ data: addressFields });
					}

					if (
						coupon &&
						quote.discount > 0 &&
						!(await reserveBudget(tx, coupon.id, quote.discount))
					) {
						throw new BudgetTaken();
					}

					const newCheckout = await tx.checkout.create({
						data: {
							id: checkoutId,
							userId: user.id,
							subtotal: quote.subtotal,
							deliveryFee: quote.deliveryFee,
							discount: quote.discount,
							serviceFee: quote.serviceFee,
							total: quote.total,
							paymentStatus: 'not_required',
							couponId: coupon?.id ?? null,
							pickupPointId,
							pickupDate: quote.pickupDate && new Date(quote.pickupDate)
						}
					});

					// One order per physical bowl: the kitchen prepares and labels each one.
					for (const { bowl, nutrition, unitPrice } of bowls) {
						for (let n = 0; n < bowl.quantity; n++) {
							await tx.order.create({
								data: {
									userId: user.id,
									checkoutId: newCheckout.id,
									addressId: savedAddress?.id ?? null,
									deliveryStreetAddress: savedAddress?.streetAddress ?? null,
									deliveryNeighborhood: savedAddress?.neighborhood ?? null,
									deliveryCity: savedAddress?.city ?? null,
									deliveryDepartment: savedAddress?.department ?? null,
									deliveryPostalCode: savedAddress?.postalCode ?? null,
									deliveryInstructions: deliveryInstructions ?? null,
									bowlSize: bowl.bowlSize,
									status: 'pending',
									includeCutlery: bowl.includeCutlery,
									totalCalories: nutrition.totalCalories,
									totalProteinG: nutrition.totalProteinG,
									totalCarbsG: nutrition.totalCarbsG,
									totalFatG: nutrition.totalFatG,
									totalFiberG: nutrition.totalFiberG,
									totalWeightG: nutrition.totalWeightG,
									totalPrice: unitPrice,
									items: {
										create: bowl.items.map((item, index) => ({
											ingredientId: item.ingredientId,
											quantityGrams: item.quantityGrams,
											sequenceOrder: index + 1
										}))
									}
								}
							});
						}
					}
					return newCheckout;
				},
				{ timeout: 15000 }
			);
		} catch (error) {
			if (error instanceof BudgetTaken) {
				return conflict('coupon_rejected', { reason: 'budget_exhausted' });
			}
			// A concurrent retry committed this checkoutId first; this tx (and its budget) rolled back.
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
				const replay = await existingCheckout(checkoutId);
				if (replay) return replay;
			}
			throw error;
		}

		const response: CreateCheckoutResponse = {
			checkoutId: checkout.id,
			orderNumber: checkout.orderNumber
		};
		return created(response);
	} catch (error) {
		console.error('Error creating checkout:', error);
		return serverError('Failed to create checkout');
	}
};

/**
 * GET /api/checkout/{id}
 */
export const getCheckout: APIGatewayProxyHandler = async (event) => {
	try {
		const id = event.pathParameters?.id ?? '';
		if (!z.string().uuid().safeParse(id).success) return notFound('Checkout not found');

		const checkout = await prisma.checkout.findUnique({
			where: { id },
			include: { pickupPoint: true }
		});
		if (!checkout) return notFound('Checkout not found');
		const { pickupPoint, pickupDate } = checkout;

		const response: CheckoutStatusResponse = {
			checkoutId: checkout.id,
			orderNumber: checkout.orderNumber,
			paymentStatus: checkout.paymentStatus as PaymentStatus,
			total: checkout.total,
			pickup:
				pickupPoint && pickupDate
					? {
							name: pickupPoint.name,
							location: pickupPoint.location,
							hours: pickupPoint.hours,
							date: toDateString(pickupDate)
						}
					: null
		};
		return success(response);
	} catch (error) {
		console.error('Error fetching checkout:', error);
		return serverError('Failed to fetch checkout');
	}
};

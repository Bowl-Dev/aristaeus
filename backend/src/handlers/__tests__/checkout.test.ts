import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { Prisma } from '@prisma/client';

vi.mock('../../lib/db.js', () => {
	const db = {
		storeConfig: { findFirst: vi.fn() },
		ingredient: { findMany: vi.fn() },
		coupon: { findUnique: vi.fn(), updateMany: vi.fn() },
		checkout: { create: vi.fn(), findUnique: vi.fn() },
		order: { count: vi.fn(), create: vi.fn() },
		user: { findUnique: vi.fn(), create: vi.fn() },
		address: { findFirst: vi.fn(), create: vi.fn() },
		pickupPoint: { findUnique: vi.fn() },
		$transaction: vi.fn()
	};
	db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
	return { default: db };
});
vi.mock('../../lib/delivery/estimate.js', () => ({ getDeliveryFee: vi.fn() }));

import prisma from '../../lib/db.js';
import { getDeliveryFee } from '../../lib/delivery/estimate.js';
import { createCheckout, quoteCheckout } from '../checkout.js';

const decimal = (n: number) => ({ toNumber: () => n });
const rice = {
	id: 1,
	category: 'base',
	caloriesPer100g: decimal(130),
	proteinGPer100g: decimal(2.7),
	carbsGPer100g: decimal(28),
	fatGPer100g: decimal(0.3),
	fiberGPer100g: null,
	pricePerG: decimal(50)
};
const sauce = { ...rice, id: 2, category: 'dressing', pricePerG: decimal(20) };
const fullBowl = (items: { ingredientId: number; quantityGrams: number }[]) => ({
	...request,
	bowls: [{ bowlSize: 450, items, includeCutlery: false, quantity: 1 }]
});
const checkoutId = 'c0ffee00-0000-4000-8000-000000000000';
const request = {
	checkoutId,
	address: 'Calle 125 # 18A-05',
	// unit price: 1200 packaging + 200g x 50 + 300 cutlery = 11500
	bowls: [
		{
			bowlSize: 250,
			items: [{ ingredientId: 1, quantityGrams: 200 }],
			includeCutlery: true,
			quantity: 2
		}
	],
	customer: { name: 'Ana', phone: '3001234567' }
};
const pickupRequest = { ...request, address: undefined, pickupPointId: 1 };
const unal = { id: 1, name: 'UNAL', active: true };
const coupon = {
	id: 7,
	code: 'HOLA10',
	type: 'percent',
	value: decimal(10),
	active: true,
	startsAt: new Date('2020-01-01T00:00:00Z'),
	endsAt: new Date('2099-01-01T00:00:00Z'),
	budgetRemaining: decimal(100000),
	minBowls: 1,
	firstPurchaseOnly: false
};

async function call(
	handler: typeof createCheckout,
	body: unknown
): Promise<APIGatewayProxyResult & { json: Record<string, unknown> }> {
	const event = { body: JSON.stringify(body), headers: {} } as unknown as APIGatewayProxyEvent;
	const response = (await handler(event, {} as Context, () => {})) as APIGatewayProxyResult;
	return { ...response, json: JSON.parse(response.body) };
}

describe('checkout handlers', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(prisma.storeConfig.findFirst).mockResolvedValue(null);
		vi.mocked(prisma.ingredient.findMany).mockResolvedValue([rice] as never);
		vi.mocked(getDeliveryFee).mockResolvedValue(4000);
		vi.mocked(prisma.checkout.findUnique).mockResolvedValue(null);
		// Store hours are checked on create: pin the clock inside the default hours.
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-11-03T17:00:00Z')); // Tuesday noon in Bogotá
	});
	afterEach(() => vi.useRealTimers());

	describe('store hours', () => {
		const tuesdayEvening = new Date('2026-11-03T21:00:00Z'); // 16:00 Bogotá, between ranges

		it('rejects a delivery order outside hours with 503 storeClosed', async () => {
			vi.setSystemTime(tuesdayEvening);
			const response = await call(createCheckout, request);

			expect(response.statusCode).toBe(503);
			expect(response.body).toContain('storeClosed');
			expect(prisma.$transaction).not.toHaveBeenCalled();
		});

		it('accepts a pickup order outside hours', async () => {
			vi.setSystemTime(tuesdayEvening);
			vi.mocked(prisma.pickupPoint.findUnique).mockResolvedValue(unal as never);
			await call(createCheckout, pickupRequest);

			expect(prisma.$transaction).toHaveBeenCalled();
		});

		it('rejects every order with 503 ordersPaused when closed manually', async () => {
			vi.mocked(prisma.storeConfig.findFirst).mockResolvedValue({ ordersPaused: true } as never);
			vi.mocked(prisma.pickupPoint.findUnique).mockResolvedValue(unal as never);
			const response = await call(createCheckout, pickupRequest);

			expect(response.statusCode).toBe(503);
			expect(response.body).toContain('ordersPaused');
		});

		it('accepts orders while paused when today is outside the closure dates', async () => {
			vi.mocked(prisma.storeConfig.findFirst).mockResolvedValue({
				ordersPaused: true,
				closedFrom: new Date('2099-01-01T00:00:00Z'),
				closedUntil: null
			} as never);
			vi.mocked(prisma.pickupPoint.findUnique).mockResolvedValue(unal as never);
			await call(createCheckout, pickupRequest);

			expect(prisma.$transaction).toHaveBeenCalled();
		});

		it('uses the saved weekly hours over the default', async () => {
			vi.mocked(prisma.storeConfig.findFirst).mockResolvedValue({
				ordersPaused: false,
				weeklyHours: { '2': [] }
			} as never);
			const response = await call(createCheckout, request);

			expect(response.statusCode).toBe(503);
			expect(response.body).toContain('storeClosed');
		});
	});

	it('quotes subtotal, delivery, discount, service fee and total', async () => {
		vi.mocked(prisma.coupon.findUnique).mockResolvedValue(coupon as never);

		const response = await call(quoteCheckout, { ...request, couponCode: 'hola10' });

		// subtotal 23000, discount 2300, no service fee
		expect(response.statusCode).toBe(200);
		expect(response.json).toEqual({
			subtotal: 23000,
			deliveryFee: 4000,
			discount: 2300,
			serviceFee: 0,
			total: 24700,
			totalBeforeDiscount: 27000,
			coupon: { code: 'HOLA10', type: 'percent', value: 10 },
			couponRejection: null,
			pickupDate: null
		});
	});

	it('accepts a full 450 g bowl plus 50 g of sauce, pricing the sauce', async () => {
		vi.mocked(prisma.ingredient.findMany).mockResolvedValue([rice, sauce] as never);

		const response = await call(
			quoteCheckout,
			fullBowl([
				{ ingredientId: 1, quantityGrams: 450 },
				{ ingredientId: 2, quantityGrams: 50 }
			])
		);

		// 1300 packaging + 450g x 50 + 50g sauce x 20 = 24800
		expect(response.statusCode).toBe(200);
		expect(response.json).toMatchObject({ subtotal: 24800 });
	});

	it('still rejects a bowl overweight without sauce', async () => {
		vi.mocked(prisma.ingredient.findMany).mockResolvedValue([rice, sauce] as never);

		const response = await call(
			quoteCheckout,
			fullBowl([
				{ ingredientId: 1, quantityGrams: 460 },
				{ ingredientId: 2, quantityGrams: 50 }
			])
		);

		expect(response.statusCode).toBe(400);
		expect(response.json.message).toMatch(/460g\) exceed bowl capacity \(450g\)/);
	});

	it('quotes a rejected coupon as 200 with the reason', async () => {
		vi.mocked(prisma.coupon.findUnique).mockResolvedValue(null);

		const response = await call(quoteCheckout, { ...request, couponCode: 'NOPE' });

		expect(response.statusCode).toBe(200);
		expect(response.json).toMatchObject({
			discount: 0,
			coupon: null,
			couponRejection: { reason: 'not_found' }
		});
	});

	it('quotes 200 at the median fee when the address cannot be priced', async () => {
		// getDeliveryFee falls back to the median past cost instead of failing (see estimate.test.ts).
		vi.mocked(getDeliveryFee).mockResolvedValue(4400);

		const response = await call(quoteCheckout, { ...request, address: 'Av Boyacá # 80-20' });

		expect(response.statusCode).toBe(200);
		expect(response.json).toMatchObject({ deliveryFee: 4400 });
	});

	it('replays an existing checkoutId without pricing or creating anything', async () => {
		vi.mocked(prisma.checkout.findUnique).mockResolvedValue({
			id: checkoutId,
			orderNumber: 1000
		} as never);

		const response = await call(createCheckout, request);

		expect(response.statusCode).toBe(200);
		expect(response.json).toEqual({ checkoutId, orderNumber: 1000 });
		expect(prisma.storeConfig.findFirst).not.toHaveBeenCalled();
		expect(getDeliveryFee).not.toHaveBeenCalled();
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	it('returns the checkout a concurrent retry created first', async () => {
		vi.mocked(prisma.checkout.findUnique)
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ id: checkoutId, orderNumber: 1000 } as never);
		vi.mocked(prisma.$transaction).mockRejectedValueOnce(
			new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
				code: 'P2002',
				clientVersion: 'test'
			})
		);

		const response = await call(createCheckout, request);

		expect(response.statusCode).toBe(200);
		expect(response.json).toEqual({ checkoutId, orderNumber: 1000 });
	});

	it('rejects a checkoutId that is not a uuid', async () => {
		const response = await call(createCheckout, { ...request, checkoutId: 'retry-1' });

		expect(response.statusCode).toBe(400);
		expect(prisma.checkout.findUnique).not.toHaveBeenCalled();
	});

	it('answers 409 when the coupon is rejected, creating nothing', async () => {
		vi.mocked(prisma.coupon.findUnique).mockResolvedValue({ ...coupon, minBowls: 3 } as never);

		const response = await call(createCheckout, { ...request, couponCode: 'HOLA10' });

		expect(response.statusCode).toBe(409);
		expect(response.json).toEqual({
			error: 'Conflict',
			message: 'coupon_rejected',
			reason: 'min_bowls',
			minBowls: 3
		});
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	it('answers 409 budget_exhausted when the reservation loses a race', async () => {
		vi.mocked(prisma.coupon.findUnique).mockResolvedValue(coupon as never);
		vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'u1' } as never);
		vi.mocked(prisma.address.findFirst).mockResolvedValue({ id: 'a1' } as never);
		vi.mocked(prisma.coupon.updateMany).mockResolvedValue({ count: 0 });

		const response = await call(createCheckout, { ...request, couponCode: 'HOLA10' });

		expect(response.statusCode).toBe(409);
		expect(response.json).toMatchObject({ reason: 'budget_exhausted' });
		expect(prisma.checkout.create).not.toHaveBeenCalled();
	});

	it('discounts exactly the delivery fee for a free_shipping coupon', async () => {
		vi.mocked(prisma.coupon.findUnique).mockResolvedValue({
			...coupon,
			type: 'free_shipping',
			value: null
		} as never);

		const response = await call(quoteCheckout, { ...request, couponCode: 'HOLA10' });

		expect(response.json).toMatchObject({
			deliveryFee: 4000,
			discount: 4000,
			total: 23000,
			totalBeforeDiscount: 27000
		});
	});

	it('treats +57 and 10-digit phones as the same user', async () => {
		vi.mocked(prisma.coupon.findUnique).mockResolvedValue({
			...coupon,
			firstPurchaseOnly: true
		} as never);
		vi.mocked(prisma.order.count).mockResolvedValue(1);

		const response = await call(quoteCheckout, {
			...request,
			couponCode: 'HOLA10',
			phone: '+573001234567'
		});

		expect(prisma.order.count).toHaveBeenCalledWith({ where: { user: { phone: '3001234567' } } });
		expect(response.json).toMatchObject({ couponRejection: { reason: 'not_first_purchase' } });
	});

	it('creates the checkout and one pending order per bowl', async () => {
		vi.mocked(prisma.coupon.findUnique).mockResolvedValue(coupon as never);
		vi.mocked(prisma.coupon.updateMany).mockResolvedValue({ count: 1 });
		vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
		vi.mocked(prisma.user.create).mockResolvedValue({ id: 'u1' } as never);
		vi.mocked(prisma.address.findFirst).mockResolvedValue(null);
		vi.mocked(prisma.address.create).mockResolvedValue({
			id: 'a1',
			streetAddress: request.address,
			neighborhood: 'Bogotá',
			city: 'Bogotá',
			department: 'Bogotá D.C.',
			postalCode: null
		} as never);
		vi.mocked(prisma.checkout.create).mockImplementation(
			(args: { data: { total: number } }) => ({ orderNumber: 1000, ...args.data }) as never
		);

		const response = await call(createCheckout, {
			...request,
			couponCode: 'HOLA10',
			customer: { name: 'Ana', phone: '+573001234567' }
		});

		expect(response.statusCode).toBe(201);
		expect(response.json).toEqual({ checkoutId, orderNumber: 1000 });
		// 23000 + delivery 4000 - discount 2300 = 24700
		expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { phone: '3001234567' } });
		expect(prisma.coupon.updateMany).toHaveBeenCalledTimes(1);
		expect(prisma.coupon.updateMany).toHaveBeenCalledWith({
			where: { id: 7, budgetRemaining: { gte: 2300 } },
			data: { budgetRemaining: { decrement: 2300 } }
		});
		expect(vi.mocked(prisma.checkout.create).mock.calls[0][0].data).toMatchObject({
			id: checkoutId,
			total: 24700,
			couponId: 7,
			paymentStatus: 'not_required'
		});
		expect(prisma.order.create).toHaveBeenCalledTimes(2);
		expect(vi.mocked(prisma.order.create).mock.calls[0][0].data).toMatchObject({
			status: 'pending',
			checkoutId,
			totalPrice: 11500,
			includeCutlery: true
		});
	});

	describe('pickup', () => {
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['Date'] });
			vi.setSystemTime(new Date('2026-11-06T17:00:00Z')); // Friday noon in Bogotá
			vi.mocked(prisma.pickupPoint.findUnique).mockResolvedValue(unal as never);
		});
		afterEach(() => vi.useRealTimers());

		it('quotes a pickup cart with no delivery fee and the next weekday', async () => {
			const response = await call(quoteCheckout, pickupRequest);

			expect(response.statusCode).toBe(200);
			expect(response.json).toMatchObject({
				deliveryFee: 0,
				total: 23000,
				pickupDate: '2026-11-09'
			});
			expect(getDeliveryFee).not.toHaveBeenCalled();
		});

		it('requires exactly one of address or pickupPointId', async () => {
			expect((await call(quoteCheckout, { ...request, pickupPointId: 1 })).statusCode).toBe(400);
			expect((await call(quoteCheckout, { bowls: request.bowls })).statusCode).toBe(400);
		});

		it('rejects an unknown or inactive point with 400', async () => {
			vi.mocked(prisma.pickupPoint.findUnique).mockResolvedValueOnce({
				...unal,
				active: false
			} as never);
			const inactive = await call(quoteCheckout, pickupRequest);
			vi.mocked(prisma.pickupPoint.findUnique).mockResolvedValueOnce(null);
			const unknown = await call(createCheckout, pickupRequest);

			expect(inactive.statusCode).toBe(400);
			expect(inactive.json).toMatchObject({ message: 'Pickup point not available' });
			expect(unknown.statusCode).toBe(400);
			expect(prisma.$transaction).not.toHaveBeenCalled();
		});

		it('rejects a free_shipping coupon on pickup', async () => {
			vi.mocked(prisma.coupon.findUnique).mockResolvedValue({
				...coupon,
				type: 'free_shipping',
				value: null
			} as never);

			const quote = await call(quoteCheckout, { ...pickupRequest, couponCode: 'HOLA10' });
			const create = await call(createCheckout, { ...pickupRequest, couponCode: 'HOLA10' });

			expect(quote.statusCode).toBe(200);
			expect(quote.json).toMatchObject({
				discount: 0,
				coupon: null,
				couponRejection: { reason: 'pickup_free_shipping' }
			});
			expect(create.statusCode).toBe(409);
			expect(create.json).toMatchObject({ reason: 'pickup_free_shipping' });
		});

		it('creates a pickup checkout with no address', async () => {
			vi.mocked(prisma.coupon.findUnique).mockResolvedValue(coupon as never);
			vi.mocked(prisma.coupon.updateMany).mockResolvedValue({ count: 1 });
			vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'u1' } as never);
			vi.mocked(prisma.checkout.create).mockImplementation(
				(args: { data: object }) => ({ orderNumber: 1000, ...args.data }) as never
			);

			const response = await call(createCheckout, { ...pickupRequest, couponCode: 'HOLA10' });

			expect(response.statusCode).toBe(201);
			expect(prisma.address.findFirst).not.toHaveBeenCalled();
			expect(prisma.address.create).not.toHaveBeenCalled();
			expect(vi.mocked(prisma.checkout.create).mock.calls[0][0].data).toMatchObject({
				deliveryFee: 0,
				discount: 2300,
				total: 20700,
				pickupPointId: 1,
				pickupDate: new Date('2026-11-09')
			});
			expect(vi.mocked(prisma.order.create).mock.calls[0][0].data).toMatchObject({
				addressId: null,
				deliveryStreetAddress: null
			});
		});
	});
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/svelte';
import { locale, waitLocale } from 'svelte-i18n';
import type { Ingredient, Menu } from '$lib/types';

const {
	getIngredientsMock,
	getMenusMock,
	getCheckoutQuoteMock,
	getPickupPointsMock,
	FakeApiError
} = vi.hoisted(() => {
	class FakeApiError extends Error {
		status: number;
		constructor(status: number, message: string) {
			super(message);
			this.status = status;
			this.name = 'ApiError';
		}
	}
	return {
		getIngredientsMock: vi.fn(),
		getMenusMock: vi.fn(),
		getCheckoutQuoteMock: vi.fn(),
		getPickupPointsMock: vi.fn(),
		FakeApiError
	};
});

vi.mock('$lib/api/client', () => ({
	getIngredients: getIngredientsMock,
	getMenus: getMenusMock,
	getCheckoutQuote: getCheckoutQuoteMock,
	getPickupPoints: getPickupPointsMock,
	ApiError: FakeApiError
}));

import Page from '../builder/+page.svelte';

const rice: Ingredient = {
	id: 1,
	name: 'Rice',
	nameEs: 'Arroz',
	nameEn: 'Rice',
	category: 'base',
	caloriesPer100g: 130,
	proteinGPer100g: 3,
	carbsGPer100g: 28,
	fatGPer100g: 0,
	fiberGPer100g: 1,
	available: true,
	displayOrder: 1,
	pricePerG: 5
};

const sampleMenu: Menu = {
	id: 10,
	nameEs: 'Bowl Clásico',
	nameEn: 'Classic Bowl',
	descriptionEs: 'Un clásico',
	descriptionEn: 'A classic',
	bowlSize: 450,
	imageUrl: null,
	active: true,
	displayOrder: 1,
	ingredients: [
		{
			ingredientId: 1,
			quantityGrams: 100,
			sequenceOrder: 1,
			nameEs: 'Arroz',
			nameEn: 'Rice',
			category: 'base'
		}
	]
} as unknown as Menu;

function findButton(container: HTMLElement, match: RegExp): HTMLButtonElement | undefined {
	return Array.from(container.querySelectorAll('button')).find((b) =>
		match.test(b.textContent ?? '')
	);
}

describe('/builder +page (view state machine)', () => {
	beforeEach(async () => {
		getIngredientsMock.mockReset();
		getMenusMock.mockReset();
		getCheckoutQuoteMock.mockReset();
		getPickupPointsMock.mockReset();
		getPickupPointsMock.mockResolvedValue([]);
		locale.set('es');
		await waitLocale();
	});

	it('shows an error message when loadIngredients fails', async () => {
		getIngredientsMock.mockRejectedValue(new FakeApiError(500, 'kaboom'));
		getMenusMock.mockResolvedValue([]);
		const { container } = render(Page);
		await waitFor(() => expect(container.textContent).toContain('kaboom'));
	});

	it('starts on the landing view', async () => {
		getIngredientsMock.mockResolvedValue([]);
		getMenusMock.mockResolvedValue([]);
		const { container } = render(Page);
		await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
	});

	it('opens the landing modal on arrival, since the apex CTA was already tapped', async () => {
		getIngredientsMock.mockResolvedValue([]);
		getMenusMock.mockResolvedValue([]);
		const { container } = render(Page);
		await waitFor(() => expect(container.textContent).toContain('Arma tu bowl'));
		expect(container.textContent).toContain('Menú');
	});

	it('opens the landing modal when the CTA is clicked', async () => {
		getIngredientsMock.mockResolvedValue([]);
		getMenusMock.mockResolvedValue([]);
		const { container } = render(Page);
		await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Ordena ahora/) as HTMLButtonElement);
		await waitFor(() => expect(container.textContent).toContain('Arma tu bowl'));
		expect(container.textContent).toContain('Menú');
	});

	it('navigates landing → modal → size when "Arma tu bowl" is clicked', async () => {
		getIngredientsMock.mockResolvedValue([]);
		getMenusMock.mockResolvedValue([]);
		const { container } = render(Page);
		await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Ordena ahora/) as HTMLButtonElement);
		await waitFor(() => expect(findButton(container, /Arma tu bowl/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Arma tu bowl/) as HTMLButtonElement);
		// Size screen heading
		await waitFor(() => expect(container.textContent).toContain('Tamaños'));
		// Grams are the dominant value on each size card
		expect(container.textContent).toContain('250g');
	});

	it('navigates landing → modal → menu when "Menú" is clicked', async () => {
		getIngredientsMock.mockResolvedValue([rice]);
		getMenusMock.mockResolvedValue([sampleMenu]);
		const { container } = render(Page);
		await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Ordena ahora/) as HTMLButtonElement);
		await waitFor(() => expect(findButton(container, /Menú/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Menú/) as HTMLButtonElement);
		await waitFor(() => expect(container.textContent).toContain('Menú sugerido'));
	});

	it('navigates size → builder when a size card is clicked', async () => {
		getIngredientsMock.mockResolvedValue([rice]);
		getMenusMock.mockResolvedValue([]);
		const { container } = render(Page);
		await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Ordena ahora/) as HTMLButtonElement);
		await waitFor(() => expect(findButton(container, /Arma tu bowl/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Arma tu bowl/) as HTMLButtonElement);
		await waitFor(() => expect(container.textContent).toContain('Tamaños'));
		// SizeCard renders the size label as a clickable card (button or clickable element)
		const mediumCard = findButton(container, /Mediano/);
		expect(mediumCard).toBeTruthy();
		await fireEvent.click(mediumCard as HTMLButtonElement);
		// Builder screen subtitle
		await waitFor(() =>
			expect(container.textContent).toContain('Selecciona ingredientes y ajusta las cantidades')
		);
	});

	// ENG-63: Builder back must return to the step that opened it, not Landing.
	it('Builder → Back returns to Size when entered from Size (not Landing)', async () => {
		getIngredientsMock.mockResolvedValue([rice]);
		getMenusMock.mockResolvedValue([]);
		const { container } = render(Page);
		await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Ordena ahora/) as HTMLButtonElement);
		await waitFor(() => expect(findButton(container, /Arma tu bowl/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Arma tu bowl/) as HTMLButtonElement);
		await waitFor(() => expect(container.textContent).toContain('Tamaños'));
		await fireEvent.click(findButton(container, /Mediano/) as HTMLButtonElement);
		await waitFor(() =>
			expect(container.textContent).toContain('Selecciona ingredientes y ajusta las cantidades')
		);
		// Back from Builder → Size, not Landing
		const backBtn = container.querySelector('button[aria-label="Volver"]') as HTMLButtonElement;
		await fireEvent.click(backBtn);
		await waitFor(() => expect(container.textContent).toContain('Tamaños'));
		expect(findButton(container, /Ordena ahora/)).toBeFalsy();
	});

	// ENG-75: editing a cart bowl round-trips through the Builder and replaces
	// the entry in place instead of appending a second one.
	describe('cart edit flow (ENG-75)', () => {
		// landing → menu → cart (ENG-118), leaving one 450g bowl of 100g rice.
		async function goToCartWithOneBowl(container: HTMLElement) {
			await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
			await fireEvent.click(findButton(container, /Ordena ahora/) as HTMLButtonElement);
			await waitFor(() => expect(findButton(container, /Menú/)).toBeTruthy());
			await fireEvent.click(findButton(container, /Menú/) as HTMLButtonElement);
			await waitFor(() => expect(container.textContent).toContain('Menú sugerido'));
			await fireEvent.click(findButton(container, /Seleccionar bowl/) as HTMLButtonElement);
			await waitFor(() => expect(container.textContent).toContain('Tu carrito'));
		}

		it('replaces the edited bowl in place and preserves its quantity', async () => {
			getIngredientsMock.mockResolvedValue([rice]);
			getMenusMock.mockResolvedValue([sampleMenu]);
			const { container } = render(Page);
			await goToCartWithOneBowl(container);

			// Bump to ×2 so we can prove the multiplier survives the edit.
			await fireEvent.click(
				container.querySelector('button[aria-label="Aumentar cantidad"]') as HTMLButtonElement
			);
			await waitFor(() => expect(container.textContent).toContain('100g'));

			await fireEvent.click(
				container.querySelector('button[aria-label="Editar bowl"]') as HTMLButtonElement
			);

			// Builder opens pre-filled with the saved bowl, and the CTA says it will
			// update rather than add.
			await waitFor(() => expect(container.textContent).toContain('100g / 450g'));
			expect(findButton(container, /Actualizar bowl/)).toBeTruthy();
			expect(findButton(container, /Agregar al carrito/)).toBeFalsy();

			// 100g → 110g (base steps by 10g), then save.
			await fireEvent.click(
				container.querySelector('button[aria-label="Aumentar Arroz"]') as HTMLButtonElement
			);
			await waitFor(() => expect(container.textContent).toContain('110g / 450g'));
			await fireEvent.click(findButton(container, /Actualizar bowl/) as HTMLButtonElement);

			await waitFor(() => expect(container.textContent).toContain('Tu carrito'));
			// One card, not two — and still ×2.
			expect(container.querySelectorAll('button[aria-label="Editar bowl"]').length).toBe(1);
			expect(container.textContent).toContain('110g');
			const qty = container.querySelector('.min-w-\\[1rem\\]');
			expect(qty?.textContent?.trim()).toBe('2');
		});

		it('leaves the bowl untouched when the edit is abandoned via Back', async () => {
			getIngredientsMock.mockResolvedValue([rice]);
			getMenusMock.mockResolvedValue([sampleMenu]);
			const { container } = render(Page);
			await goToCartWithOneBowl(container);

			await fireEvent.click(
				container.querySelector('button[aria-label="Editar bowl"]') as HTMLButtonElement
			);
			await waitFor(() => expect(container.textContent).toContain('100g / 450g'));
			await fireEvent.click(
				container.querySelector('button[aria-label="Aumentar Arroz"]') as HTMLButtonElement
			);
			await waitFor(() => expect(container.textContent).toContain('110g / 450g'));

			// Back discards the edit and returns to the cart (not Size/Menu).
			await fireEvent.click(
				container.querySelector('button[aria-label="Volver"]') as HTMLButtonElement
			);
			await waitFor(() => expect(container.textContent).toContain('Tu carrito'));
			expect(container.querySelectorAll('button[aria-label="Editar bowl"]').length).toBe(1);
			expect(container.textContent).toContain('100g');
			expect(container.textContent).not.toContain('110g');
		});

		it('cart → delivery prices the order with a server quote before enabling payment', async () => {
			getIngredientsMock.mockResolvedValue([rice]);
			getMenusMock.mockResolvedValue([sampleMenu]);
			getCheckoutQuoteMock.mockResolvedValue({
				subtotal: 1800,
				deliveryFee: 5000,
				discount: 0,
				serviceFee: 1000,
				total: 7800,
				totalBeforeDiscount: 7800,
				coupon: null,
				couponRejection: null,
				pickupDate: null
			});
			const { container } = render(Page);
			await goToCartWithOneBowl(container);
			await fireEvent.click(findButton(container, /Continuar a entrega/) as HTMLButtonElement);
			await waitFor(() => expect(findButton(container, /Hacer pedido/)?.disabled).toBe(true));

			const address = container.querySelector('#delivery-address') as HTMLTextAreaElement;
			await fireEvent.input(address, { target: { value: 'Cra 7 # 50-10' } });
			await fireEvent.blur(address);
			await waitFor(() =>
				expect(findButton(container, /Hacer pedido/)?.textContent).toMatch(/7\.800/)
			);
			expect(getCheckoutQuoteMock.mock.calls[0][0].bowls).toEqual([
				{
					bowlSize: 450,
					items: [{ ingredientId: 1, quantityGrams: 100 }],
					includeCutlery: false,
					quantity: 1
				}
			]);
		});

		// AL-55: the fulfillment step sits between the cart and the checkout screens.
		describe('fulfillment step', () => {
			const unal = {
				id: 1,
				name: 'UNAL',
				location: 'Facultad de Medicina',
				hours: 'Lunes a viernes, 12pm – 2pm',
				active: true,
				displayOrder: 1
			};
			const closed = { ...unal, id: 2, name: 'CERRADO', active: false };

			async function openFulfillment(points: (typeof unal)[]) {
				getIngredientsMock.mockResolvedValue([rice]);
				getMenusMock.mockResolvedValue([sampleMenu]);
				getPickupPointsMock.mockResolvedValue(points);
				getCheckoutQuoteMock.mockResolvedValue({
					subtotal: 1800,
					deliveryFee: 0,
					discount: 0,
					serviceFee: 0,
					total: 1800,
					totalBeforeDiscount: 1800,
					coupon: null,
					couponRejection: null,
					pickupDate: '2026-11-02'
				});
				const { container } = render(Page);
				await goToCartWithOneBowl(container);
				await fireEvent.click(findButton(container, /Continuar a entrega/) as HTMLButtonElement);
				return container;
			}

			const continueButton = (c: HTMLElement) =>
				findButton(c, /^\s*Continuar\s*$/) as HTMLButtonElement;

			it('lists only active points and goes to the pickup view', async () => {
				const container = await openFulfillment([unal, closed]);
				await waitFor(() => expect(container.textContent).toContain('¿Cómo recibes tu pedido?'));
				expect(container.textContent).toContain('Facultad de Medicina');
				expect(container.textContent).not.toContain('CERRADO');
				expect(continueButton(container).disabled).toBe(true);

				await fireEvent.click(container.querySelector('input[value="1"]') as HTMLInputElement);
				await fireEvent.click(continueButton(container));
				await waitFor(() => expect(container.textContent).toContain('Confirma tu recogida'));
				expect(getCheckoutQuoteMock.mock.calls[0][0].pickupPointId).toBe(1);

				await fireEvent.click(
					container.querySelector('button[aria-label="Volver"]') as HTMLButtonElement
				);
				await waitFor(() => expect(container.textContent).toContain('¿Cómo recibes tu pedido?'));
			});

			it('Domicilio goes to the delivery view, whose back returns to the choice', async () => {
				const container = await openFulfillment([unal]);
				await waitFor(() => expect(container.textContent).toContain('Domicilio'));
				await fireEvent.click(
					container.querySelector('input[value="delivery"]') as HTMLInputElement
				);
				await fireEvent.click(continueButton(container));
				await waitFor(() => expect(container.querySelector('#delivery-address')).toBeTruthy());

				await fireEvent.click(
					container.querySelector('button[aria-label="Volver"]') as HTMLButtonElement
				);
				await waitFor(() => expect(container.textContent).toContain('¿Cómo recibes tu pedido?'));
			});

			it('skips the step when no point is active', async () => {
				const container = await openFulfillment([closed]);
				await waitFor(() => expect(container.querySelector('#delivery-address')).toBeTruthy());
				expect(container.textContent).not.toContain('¿Cómo recibes tu pedido?');
			});
		});
	});

	it('Menu → Seleccionar bowl adds it to the cart, and Back returns to Menu (ENG-118)', async () => {
		getIngredientsMock.mockResolvedValue([rice]);
		getMenusMock.mockResolvedValue([sampleMenu]);
		const { container } = render(Page);
		await waitFor(() => expect(findButton(container, /Ordena ahora/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Ordena ahora/) as HTMLButtonElement);
		await waitFor(() => expect(findButton(container, /Menú/)).toBeTruthy());
		await fireEvent.click(findButton(container, /Menú/) as HTMLButtonElement);
		await waitFor(() => expect(container.textContent).toContain('Menú sugerido'));
		await fireEvent.click(findButton(container, /Seleccionar bowl/) as HTMLButtonElement);
		// Straight to the cart, skipping the Builder.
		await waitFor(() => expect(container.textContent).toContain('Tu carrito'));
		expect(container.querySelectorAll('button[aria-label="Editar bowl"]').length).toBe(1);
		// Back from Cart → Menu, not Landing
		const backBtn = container.querySelector('button[aria-label="Volver"]') as HTMLButtonElement;
		await fireEvent.click(backBtn);
		await waitFor(() => expect(container.textContent).toContain('Menú sugerido'));
		expect(findButton(container, /Ordena ahora/)).toBeFalsy();
	});
});

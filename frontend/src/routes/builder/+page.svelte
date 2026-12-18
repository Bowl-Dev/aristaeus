<script lang="ts">
	import { onMount } from 'svelte';
	import {
		type Ingredient,
		type Menu as MenuType,
		type BowlSize,
		type PickupPoint,
		type WeeklyHours,
		type StoreConfigResponse,
		MAX_CART_BOWLS,
		isOpenAt,
		isClosedOn
	} from '$lib/types';
	import { SvelteMap } from 'svelte/reactivity';
	import { getIngredients, getMenus, getConfig, getPickupPoints, ApiError } from '$lib/api/client';
	import {
		addBowl,
		removeAt,
		incrementAt,
		decrementAt,
		replaceAt,
		type BowlSnapshot
	} from '$lib/utils/cart';
	import Landing from '$lib/components/Landing.svelte';
	import LandingModal from '$lib/components/LandingModal.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import Size from '$lib/components/Size.svelte';
	import Builder from '$lib/components/Builder.svelte';
	import Cart from '$lib/components/Cart.svelte';
	import Delivery from '$lib/components/Delivery.svelte';
	import Fulfillment from '$lib/components/Fulfillment.svelte';
	import Pickup from '$lib/components/Pickup.svelte';
	import PauseModal from '$lib/components/PauseModal.svelte';

	// View state
	let view = $state<
		'landing' | 'menu' | 'size' | 'builder' | 'cart' | 'fulfillment' | 'delivery' | 'pickup'
	>('landing');
	let showLandingModal = $state(false);

	// Service-paused state (fail-open: null config = open). Derived from `now` (declared
	// below) so a dated closure (ENG-175) starts and ends without a reload.
	let config = $state<StoreConfigResponse | null>(null);
	let showPauseModal = $state(false);

	// Outside service hours (ENG-117): delivery is blocked, browsing and pickup are not.
	// Fail-open: null hours (config not loaded) count as open. `now` ticks so an open
	// tab crosses opening/closing time without a reload.
	let weeklyHours = $state<WeeklyHours | null>(null);
	let now = $state(new Date());
	const ordersPaused = $derived(config !== null && isClosedOn(now, config));
	// The day after closedUntil, for "Volvemos el …".
	const reopensOn = $derived(
		config?.closedUntil
			? new Date(Date.parse(`${config.closedUntil}T00:00:00Z`) + 86_400_000)
					.toISOString()
					.slice(0, 10)
			: null
	);
	const storeClosed = $derived(weeklyHours !== null && !isOpenAt(now, weeklyHours));
	let showClosedModal = $state(false);
	// Dismissing the closed modal opened from "Ordena" carries on to the landing modal.
	let closedThenLanding = false;

	function startOrder() {
		if (ordersPaused) {
			showPauseModal = true;
		} else if (storeClosed) {
			closedThenLanding = true;
			showClosedModal = true;
		} else {
			showLandingModal = true;
		}
	}

	// Data
	let ingredients = $state<Ingredient[]>([]);
	let menus = $state<MenuType[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	// Active pickup points. Empty (no points, or the fetch failed) skips the
	// fulfillment step and the cart goes straight to delivery.
	let pickupPoints = $state<PickupPoint[]>([]);
	let fulfillment = $state<'delivery' | number | null>(null);
	const pickupPoint = $derived(pickupPoints.find((p) => p.id === fulfillment));

	// Bowl state
	let selectedBowlSize = $state<BowlSize | null>(null);
	let selectedItems = new SvelteMap<number, number>();
	let includeCutlery = $state(false);

	// Navigation breadcrumbs: track how the user entered Builder / Cart so the
	// back button returns to the actual previous view instead of always Landing.
	let builderEntry = $state<'size' | 'cart' | null>(null);
	let cartEntry = $state<'menu' | 'size' | 'builder'>('builder');

	// Index of the cart bowl currently being edited, or null when the Builder is
	// composing a new bowl. Drives whether saving replaces or appends (ENG-75).
	let editingIndex = $state<number | null>(null);

	// Cart: saved bowl snapshots with quantity multiplier
	let bowls = $state<BowlSnapshot[]>([]);
	const cartCount = $derived(bowls.length);

	async function loadIngredients() {
		loading = true;
		error = null;
		try {
			[ingredients, menus] = await Promise.all([getIngredients(), getMenus()]);
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'Failed to load ingredients';
		} finally {
			loading = false;
		}
	}

	// Fail-open: any error leaves ordering enabled so a config outage never
	// blocks the app. Runs independently of ingredient loading.
	async function loadConfig() {
		try {
			config = await getConfig();
			weeklyHours = config.weeklyHours;
			if (ordersPaused) showPauseModal = true;
		} catch {
			config = null;
		}
	}

	async function loadPickupPoints() {
		try {
			pickupPoints = (await getPickupPoints()).filter((p) => p.active);
		} catch {
			pickupPoints = [];
		}
	}

	onMount(() => {
		loadIngredients();
		// Arriving here means "Ordena ahora" was already tapped on the apex, so open
		// the choice right away (after config, so paused/closed still gate it).
		loadConfig().then(() => {
			if (view === 'landing') startOrder();
		});
		loadPickupPoints();
		const tick = setInterval(() => (now = new Date()), 60_000);
		return () => clearInterval(tick);
	});

	function clearSelection() {
		selectedItems.clear();
		selectedBowlSize = null;
		includeCutlery = false;
	}

	// A menu bowl goes straight into the cart with its recipe (ENG-118); the
	// customer edits it from there if they want changes.
	function handleMenuSelect(menu: MenuType) {
		bowls = addBowl(
			bowls,
			menu.bowlSize,
			new Map(menu.ingredients.map((i) => [i.ingredientId, i.quantityGrams]))
		);
		cartEntry = 'menu';
		view = 'cart';
	}

	// Menu and Size are reached directly from Landing, so their back goes there.
	function backToLanding() {
		clearSelection();
		view = 'landing';
	}

	// Builder returns to whichever step opened it (Size or Cart). Ingredient
	// progress and bowl size are intentionally discarded on Back (see ENG-63) —
	// which for an edit means the cart bowl is left exactly as it was.
	function handleBuilderBack() {
		const target = builderEntry === 'cart' ? 'cart' : 'size';
		clearSelection();
		builderEntry = null;
		editingIndex = null;
		view = target;
	}

	function goToCart() {
		if (bowls.length > 0) {
			cartEntry = view as 'menu' | 'size' | 'builder';
			view = 'cart';
		}
	}

	// Cart returns to the view that opened it (header cart icon from Menu/Size/
	// Builder, or add-to-cart from Builder), not unconditionally to Builder.
	function handleCartBack() {
		view = cartEntry;
	}

	// Loads a saved bowl back into the Builder for editing. The snapshot's items
	// are copied into the live map, so abandoning the edit cannot mutate the cart.
	function handleEditBowl(index: number) {
		const bowl = bowls[index];
		if (!bowl) return;
		clearSelection();
		selectedBowlSize = bowl.bowlSize;
		bowl.items.forEach((grams, ingredientId) => selectedItems.set(ingredientId, grams));
		includeCutlery = bowl.includeCutlery;
		editingIndex = index;
		builderEntry = 'cart';
		view = 'builder';
	}

	// Saving replaces the entry being edited (keeping its ×N) and appends only
	// when composing a new bowl.
	function addCurrentBowlToCart() {
		const size = selectedBowlSize ?? 450;
		bowls =
			editingIndex !== null
				? replaceAt(bowls, editingIndex, size, selectedItems, includeCutlery)
				: addBowl(bowls, size, selectedItems, includeCutlery);
		clearSelection();
		editingIndex = null;
		builderEntry = null;
		cartEntry = 'builder';
		view = 'cart';
	}

	function handleRemoveBowl(index: number) {
		bowls = removeAt(bowls, index);
		if (bowls.length === 0) view = 'landing';
	}

	function handleIncreaseBowl(index: number) {
		bowls = incrementAt(bowls, index);
	}

	function handleDecreaseBowl(index: number) {
		// decrementAt clamps at 1, so this can never empty the cart.
		bowls = decrementAt(bowls, index);
	}
</script>

{#if error}
	<p class="p-4 text-center text-sm text-red-500">{error}</p>
{/if}

{#if view === 'landing'}
	<Landing onOrderNow={startOrder} />
{:else if view === 'menu'}
	<Menu
		{menus}
		{loading}
		{cartCount}
		onBack={backToLanding}
		onCart={goToCart}
		onSelect={handleMenuSelect}
	/>
{:else if view === 'size'}
	<Size
		{cartCount}
		onBack={backToLanding}
		onCart={goToCart}
		onSelect={(size) => {
			selectedBowlSize = size;
			builderEntry = 'size';
			view = 'builder';
		}}
	/>
{:else if view === 'builder'}
	<Builder
		{ingredients}
		{loading}
		bowlSize={selectedBowlSize ?? 450}
		{selectedItems}
		{cartCount}
		bind:includeCutlery
		onBack={handleBuilderBack}
		onCart={goToCart}
		onAddToCart={addCurrentBowlToCart}
		onUpsize={(size) => (selectedBowlSize = size)}
		isEditing={editingIndex !== null}
		cartFull={bowls.length >= MAX_CART_BOWLS}
	/>
{:else if view === 'cart'}
	<Cart
		{ingredients}
		{bowls}
		{cartCount}
		onBack={handleCartBack}
		onProceedToDelivery={() => (view = pickupPoints.length > 0 ? 'fulfillment' : 'delivery')}
		onCreateAnother={startOrder}
		onRemoveBowl={handleRemoveBowl}
		onIncreaseBowl={handleIncreaseBowl}
		onDecreaseBowl={handleDecreaseBowl}
		onEditBowl={handleEditBowl}
	/>
{:else if view === 'fulfillment'}
	<Fulfillment
		points={pickupPoints}
		{cartCount}
		bind:selected={fulfillment}
		onBack={() => (view = 'cart')}
		onContinue={() => (view = pickupPoint ? 'pickup' : 'delivery')}
	/>
{:else if view === 'delivery'}
	<Delivery
		{ingredients}
		{bowls}
		{cartCount}
		onBack={() => (view = pickupPoints.length > 0 ? 'fulfillment' : 'cart')}
		{storeClosed}
		onStoreClosed={() => (showClosedModal = true)}
	/>
{:else if view === 'pickup' && pickupPoint}
	<Pickup
		{ingredients}
		{bowls}
		point={pickupPoint}
		{cartCount}
		onBack={() => (view = 'fulfillment')}
	/>
{/if}

{#if showPauseModal}
	<PauseModal
		message={config?.closureMessage}
		{reopensOn}
		onDismiss={() => (showPauseModal = false)}
	/>
{/if}

{#if showClosedModal}
	<PauseModal
		weeklyHours={weeklyHours ?? undefined}
		onDismiss={() => {
			showClosedModal = false;
			if (closedThenLanding) showLandingModal = true;
			closedThenLanding = false;
		}}
	/>
{/if}

{#if showLandingModal}
	<LandingModal
		onFromScratch={() => {
			showLandingModal = false;
			clearSelection();
			view = 'size';
		}}
		onMenu={() => {
			showLandingModal = false;
			clearSelection();
			view = 'menu';
		}}
		onCancel={() => (showLandingModal = false)}
	/>
{/if}

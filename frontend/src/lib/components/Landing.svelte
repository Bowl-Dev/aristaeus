<script lang="ts">
	import { _ } from 'svelte-i18n';
	import { base, resolve } from '$app/paths';
	import HeroBackdrop from './organisms/HeroBackdrop.svelte';
	import HeroCopy from './molecules/HeroCopy.svelte';
	import Button from './atoms/Button.svelte';

	let { onOrderNow, showAbout = false }: { onOrderNow: () => void; showAbout?: boolean } = $props();
</script>

<HeroBackdrop imageSrc={`${base}/LandingBackground.webp`} imageAlt="Bowl de comida">
	<div class="flex flex-col items-center gap-8">
		<HeroCopy subtitle={$_('landing.subtitle')} />
		<div class="flex flex-col items-center gap-4">
			<Button variant="primary" onclick={onOrderNow}>
				{$_('landing.cta')}
			</Button>
			{#if showAbout}
				<a
					href={resolve('/nosotros')}
					class="text-sm text-pure-white underline underline-offset-4 hover:opacity-90"
				>
					{$_('landing.about')}
				</a>
			{/if}
		</div>
	</div>
</HeroBackdrop>

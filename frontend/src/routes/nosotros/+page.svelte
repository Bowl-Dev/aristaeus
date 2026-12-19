<script lang="ts">
	import { _, json } from 'svelte-i18n';
	import { base, resolve } from '$app/paths';
	import { ALGRAMO_WHATSAPP, BUILDER_URL } from '$lib/constants';

	// "Quiénes somos" (ENG-125, Figma "Homepage Quienes somos" 221:1269).
	type Item = { icon?: string; title: string; body: string };
	const lines = (key: string) => $json(key) as string[];
	const items = (key: string) => $json(key) as Item[];
	const whatsapp = (key: string) =>
		`https://wa.me/${ALGRAMO_WHATSAPP}?text=${encodeURIComponent($_(key))}`;

	const eyebrow = 'm-0 text-xs font-bold tracking-[0.1em] text-dark-green';
	const heading = 'm-0 pt-4 text-[30px] leading-[1.25] font-extrabold tracking-[-0.02em]';
	const pill =
		'rounded-full px-4 py-1.5 text-xs font-bold tracking-[0.04em] bg-dark-green text-light-green';
	const outlinePill =
		'rounded-full border border-dark-green px-4 py-2 text-sm font-semibold text-dark-green';
	const ctaBase =
		'inline-flex items-center justify-center gap-2 rounded-full px-7 py-3.5 text-sm font-bold uppercase tracking-[0.05em] no-underline transition-opacity hover:opacity-95';
</script>

{#snippet arrow(file: string, width = 16)}
	<img src="{base}/nosotros/{file}.svg" alt="" {width} height="16" />
{/snippet}

{#snippet title(key: string, cls = '')}
	<h2 class="{heading} {cls}">
		{#each lines(key) as line (line)}<span class="block">{line}</span>{/each}
	</h2>
{/snippet}

<!-- BUILDER_URL is another host in production and wa.me is external: neither is app navigation. -->
<!-- eslint-disable svelte/no-navigation-without-resolve -->
<svelte:head><title>alGramo · {$_('landing.about')}</title></svelte:head>

<main class="min-h-svh bg-white-green text-text-black">
	<header class="sticky top-0 z-20 border-b border-accent-gray bg-pure-white px-4 py-5">
		<div class="mx-auto flex max-w-[672px] items-center gap-3">
			<a
				href={resolve('/')}
				aria-label={$_('about.back')}
				class="flex rounded-lg p-0.5 hover:bg-black/5"
			>
				<img src="{base}/nosotros/back.svg" alt="" width="20" height="20" />
			</a>
			<p class="m-0 text-2xl font-bold tracking-[-0.025em] text-black">alGramo.</p>
		</div>
	</header>

	<!-- Hero -->
	<section class="relative flex min-h-[770px] items-end overflow-hidden">
		<img
			src="{base}/nosotros/hero.jpg"
			alt=""
			class="absolute inset-0 h-full w-full object-cover"
		/>
		<div class="absolute inset-0 bg-gradient-to-t from-black/70 from-40% to-black/10"></div>
		<div class="relative mx-auto w-full max-w-[672px] px-6 pb-12">
			<p class="m-0 text-xs font-semibold tracking-[0.1em] text-light-green">
				{$_('about.hero.eyebrow')}
			</p>
			<h1
				class="m-0 pt-3 text-4xl leading-[1.25] font-extrabold tracking-[-0.02em] text-pure-white"
			>
				{#each lines('about.hero.title') as line (line)}<span class="block">{line}</span>{/each}
			</h1>
			<p class="m-0 pt-4 pb-8 text-base leading-[26px] text-pure-white/80">
				{$_('about.hero.body')}
			</p>
			<a href={BUILDER_URL} class="{ctaBase} bg-dark-green text-light-green">
				{$_('about.cta')}{@render arrow('arrow-light')}
			</a>
		</div>
	</section>

	<!-- Quiénes somos -->
	<section class="mx-auto max-w-[672px] px-6 py-16">
		<p class={eyebrow}>{$_('about.who.eyebrow')}</p>
		{@render title('about.who.title')}
		{#each lines('about.who.body') as p, i (p)}
			<p class="m-0 text-base leading-[26px] text-text-gray {i === 0 ? 'pt-6' : 'pt-4'}">{p}</p>
		{/each}
		<img
			src="{base}/nosotros/preparacion.jpg"
			alt={$_('about.who.imageAlt')}
			class="mt-10 h-64 w-full rounded-sheet object-cover"
		/>
	</section>

	<!-- Nuestro propósito -->
	<section class="bg-warm-beige px-6 py-14">
		<div class="mx-auto max-w-[672px]">
			<p class={eyebrow}>{$_('about.purpose.eyebrow')}</p>
			{@render title('about.purpose.title')}
			<ul class="m-0 flex list-none flex-col gap-6 p-0 pt-10">
				{#each items('about.purpose.items') as item (item.title)}
					<li class="flex items-start gap-5">
						<span
							class="flex size-12 shrink-0 items-center justify-center rounded-card bg-white-green text-xl"
							aria-hidden="true">{item.icon}</span
						>
						<div>
							<p class="m-0 text-base leading-6 font-bold">{item.title}</p>
							<p class="m-0 pt-1 text-sm leading-[22.75px] text-text-gray">{item.body}</p>
						</div>
					</li>
				{/each}
			</ul>
			<div class="flex flex-wrap gap-3 pt-10">
				{#each lines('about.purpose.tags') as tag (tag)}<span class={pill}>{tag}</span>{/each}
			</div>
		</div>
	</section>

	<!-- ¿Por qué alGramo? -->
	<section class="mx-auto max-w-[672px] px-6 py-16">
		<p class={eyebrow}>{$_('about.why.eyebrow')}</p>
		{@render title('about.why.title')}
		<p class="m-0 pt-4 text-base leading-[26px] text-text-gray">{$_('about.why.body')}</p>
		<ol class="relative m-0 grid list-none grid-cols-4 gap-2 p-0 pt-12">
			<span class="absolute top-[72px] right-6 left-6 h-px bg-warm-beige" aria-hidden="true"></span>
			{#each items('about.why.steps') as step, i (step.title)}
				<li class="relative flex flex-col items-center text-center">
					<span
						class="mb-3 flex size-12 items-center justify-center rounded-full bg-dark-green text-xs font-extrabold text-light-green"
						>{i + 1}</span
					>
					<p class="m-0 pb-1 text-xs leading-[15px] font-bold">{step.title}</p>
					<p class="m-0 text-[10.4px] leading-[13px] text-[#6a7282]">{step.body}</p>
				</li>
			{/each}
		</ol>
	</section>

	<!-- Para empresas -->
	<section class="relative flex h-80 items-end overflow-hidden">
		<img
			src="{base}/nosotros/empresas.jpg"
			alt={$_('about.business.imageAlt')}
			class="absolute inset-0 h-full w-full object-cover"
		/>
		<div class="absolute inset-0 bg-gradient-to-t from-black/75 from-55% to-black/10"></div>
		<div class="relative mx-auto w-full max-w-[672px] px-6 pb-10">
			<p class="m-0 text-xs font-bold tracking-[0.1em] text-light-green">
				{$_('about.business.eyebrow')}
			</p>
			<h2 class="m-0 py-3 text-2xl leading-[30px] font-extrabold text-pure-white">
				{$_('about.business.title')}
			</h2>
		</div>
	</section>
	<section class="mx-auto max-w-[672px] px-6 py-10">
		{#each lines('about.business.body') as p, i (p)}
			<p class="m-0 text-base leading-[26px] text-text-gray {i > 0 ? 'pt-4' : ''}">{p}</p>
		{/each}
		<div class="flex flex-wrap gap-3 py-8">
			{#each lines('about.business.tags') as tag (tag)}<span class={outlinePill}>{tag}</span>{/each}
		</div>
		<a
			href={whatsapp('about.business.whatsapp')}
			target="_blank"
			rel="noopener noreferrer"
			class="{ctaBase} w-full bg-dark-green py-4 text-light-green"
		>
			{$_('about.business.cta')}{@render arrow('arrow-light')}
		</a>
	</section>

	<!-- Universidades -->
	<section class="mx-auto max-w-[672px] px-6 py-14">
		<p class={eyebrow}>{$_('about.campus.eyebrow')}</p>
		{@render title('about.campus.title')}
		<p class="m-0 pt-4 text-base leading-[26px] text-text-gray">{$_('about.campus.body')}</p>
		<ol class="m-0 flex list-none flex-col gap-3 p-0 pt-8">
			{#each items('about.campus.steps') as step, i (step.title)}
				<li class="flex items-start gap-4 rounded-card bg-warm-beige p-4">
					<span
						class="flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-white-green text-lg"
						aria-hidden="true">{step.icon}</span
					>
					<div>
						<p class="m-0 flex items-center gap-2">
							<span class="text-xs font-bold text-dark-green">0{i + 1}</span>
							<span class="text-sm font-bold">{step.title}</span>
						</p>
						<p class="m-0 pt-0.5 text-sm leading-5 text-text-gray">{step.body}</p>
					</div>
				</li>
			{/each}
		</ol>
		<div class="my-8 flex items-center gap-3 rounded-card bg-dark-green px-5 py-4">
			<span class="text-2xl" aria-hidden="true">🎓</span>
			<div>
				<p class="m-0 text-sm font-bold text-light-green">{$_('about.campus.freeTitle')}</p>
				<p class="m-0 text-xs text-pure-white/70">{$_('about.campus.freeBody')}</p>
			</div>
		</div>
		<a
			href={whatsapp('about.campus.whatsapp')}
			target="_blank"
			rel="noopener noreferrer"
			class="{ctaBase} w-full border border-dark-green py-4 text-dark-green"
		>
			{$_('about.campus.cta')}{@render arrow('arrow-dark-narrow', 15.49)}
		</a>
	</section>

	<!-- Cierre -->
	<section class="px-4 pb-10">
		<div
			class="relative mx-auto flex min-h-[340px] max-w-[672px] flex-col items-center justify-center overflow-hidden rounded-sheet px-8 py-16 text-center"
		>
			<img
				src="{base}/nosotros/hero.jpg"
				alt=""
				class="absolute inset-0 h-full w-full object-cover"
			/>
			<div class="absolute inset-0 bg-black/60"></div>
			<div class="relative flex flex-col items-center">
				<h2
					class="m-0 pb-4 text-[30px] leading-[1.25] font-extrabold tracking-[-0.02em] text-pure-white"
				>
					{#each lines('about.closing.title') as line (line)}<span class="block">{line}</span
						>{/each}
				</h2>
				<p class="m-0 max-w-[308px] pb-8 text-sm text-pure-white/70">
					{$_('about.closing.body')}
				</p>
				<a href={BUILDER_URL} class="{ctaBase} bg-light-green font-extrabold text-dark-green">
					{$_('about.cta')}{@render arrow('arrow-dark')}
				</a>
			</div>
		</div>
	</section>
</main>

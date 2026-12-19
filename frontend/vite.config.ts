// ponytail: package.json still carries autoprefixer and postcss (Tailwind 4 runs
// through @tailwindcss/vite, no postcss config in the repo), two unused build deps.
// Drop them at the next dependency bump.
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()]
});

import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { devSignIn } from './scripts/dev-sign-in.ts';

export default defineConfig({
  plugins: [tailwindcss(), sveltekit({ adapter: adapter() }), devSignIn()],
});

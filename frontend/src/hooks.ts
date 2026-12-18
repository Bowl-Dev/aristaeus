import type { Reroute } from '@sveltejs/kit';

// One build serves three hostnames (ENG-125): the apex is the landing page,
// builder.<domain> opens the ordering flow at / and admin.<domain> opens the admin
// hub at /. Only the root is mapped: /order, /privacy and /admin/* keep their
// paths on every host, so in-app links need no host awareness.
export const reroute: Reroute = ({ url }) => {
	if (url.pathname !== '/') return;
	if (url.hostname.startsWith('builder.')) return '/builder';
	if (url.hostname.startsWith('admin.')) return '/admin';
};

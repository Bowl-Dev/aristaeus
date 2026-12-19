import { base } from '$app/paths';

// Display order for ingredient categories, shared by the customer Builder and
// the kitchen/admin order view so the two surfaces can't drift apart. This is
// presentation only — robot assembly uses each item's `sequenceOrder`.
export const CATEGORY_ORDER = ['base', 'protein', 'vegetable', 'topping', 'dressing'];

// Where "Ordena ahora" / "Arma tu bowl" go: builder.<domain> in production (set at
// build time), the /builder route locally.
export const BUILDER_URL = import.meta.env.VITE_BUILDER_URL || `${base}/builder`;

// The customer site's root, for links out of the admin host (admin.<domain>/ is the
// admin hub, so a relative / would not leave it).
export const SITE_URL = import.meta.env.VITE_SITE_URL || `${base}/`;

// alGramo WhatsApp number (wa.me format: country code, no +).
export const ALGRAMO_WHATSAPP = '573024712948';

// Nequi / Bre-B number customers pay to (no in-app payment yet).
export const NEQUI_NUMBER = '3027890791';

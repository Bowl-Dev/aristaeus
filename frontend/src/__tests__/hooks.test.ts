import { describe, it, expect } from 'vitest';
import { reroute } from '../hooks';

const at = (href: string) => reroute({ url: new URL(href), fetch });

describe('reroute (one build, three hosts)', () => {
	it('maps each host root to its app', () => {
		expect(at('https://algramo.app/')).toBeUndefined();
		expect(at('https://builder.algramo.app/')).toBe('/builder');
		expect(at('https://admin.algramo.app/')).toBe('/admin');
		expect(at('https://builder.dev.algramo.app/')).toBe('/builder');
	});

	it('leaves every other path alone', () => {
		expect(at('https://builder.algramo.app/order?c=1')).toBeUndefined();
		expect(at('https://admin.algramo.app/admin/orders')).toBeUndefined();
		expect(at('http://localhost:5173/builder')).toBeUndefined();
	});
});

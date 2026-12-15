import { describe, it, expect } from 'vitest';
import { isClosedOn, isOpenAt, DEFAULT_WEEKLY_HOURS as hours } from '@aristaeus/shared';

// Bogotá is UTC-5. 2026-11-03 is a Tuesday, 2026-11-07 a Saturday.
describe('isOpenAt', () => {
	it.each([
		['Tue 09:29', '2026-11-03T14:29:00Z', false],
		['Tue 09:30', '2026-11-03T14:30:00Z', true],
		['Tue 14:59', '2026-11-03T19:59:00Z', true],
		['Tue 15:00', '2026-11-03T20:00:00Z', false],
		['Tue 17:00', '2026-11-03T22:00:00Z', true],
		['Tue 19:30', '2026-11-04T00:30:00Z', false],
		['Sat 10:59', '2026-11-07T15:59:00Z', false],
		['Sat 11:00', '2026-11-07T16:00:00Z', true],
		['Sat 16:00', '2026-11-07T21:00:00Z', false]
	])('%s → %s', (_when, now, expected) => {
		expect(isOpenAt(new Date(now), hours)).toBe(expected);
	});

	it('treats a missing or empty day as closed', () => {
		expect(isOpenAt(new Date('2026-11-03T15:00:00Z'), { '2': [] })).toBe(false);
		expect(isOpenAt(new Date('2026-11-03T15:00:00Z'), {})).toBe(false);
	});
});

describe('isClosedOn', () => {
	const range = { closedFrom: '2026-12-24', closedUntil: '2026-12-26' };
	it.each([
		['not paused', '2026-12-25T15:00:00Z', { ordersPaused: false, ...range }, false],
		[
			'paused, no dates',
			'2026-12-25T15:00:00Z',
			{ ordersPaused: true, closedFrom: null, closedUntil: null },
			true
		],
		['before range', '2026-12-23T15:00:00Z', { ordersPaused: true, ...range }, false],
		['first day', '2026-12-24T05:00:00Z', { ordersPaused: true, ...range }, true],
		['last day', '2026-12-27T04:59:00Z', { ordersPaused: true, ...range }, true],
		['after range', '2026-12-27T05:00:00Z', { ordersPaused: true, ...range }, false],
		[
			'only from',
			'2026-12-23T15:00:00Z',
			{ ordersPaused: true, closedFrom: '2026-12-24', closedUntil: null },
			false
		],
		[
			'only until',
			'2026-12-30T15:00:00Z',
			{ ordersPaused: true, closedFrom: null, closedUntil: '2026-12-26' },
			false
		],
		// 03:00Z on the 25th is still 22:00 on the 24th in Bogotá
		[
			'Bogotá day, not UTC',
			'2026-12-25T03:00:00Z',
			{ ordersPaused: true, closedFrom: '2026-12-25', closedUntil: null },
			false
		]
	])('%s', (_case, now, config, expected) => {
		expect(isClosedOn(new Date(now), config)).toBe(expected);
	});
});

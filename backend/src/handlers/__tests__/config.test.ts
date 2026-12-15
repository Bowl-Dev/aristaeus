import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';

vi.mock('../../lib/db.js', () => ({
	default: { storeConfig: { findFirst: vi.fn(), upsert: vi.fn() } }
}));

import prisma from '../../lib/db.js';
import { updateConfig } from '../config.js';

async function put(body: unknown): Promise<APIGatewayProxyResult> {
	const event = {
		body: JSON.stringify(body),
		headers: { 'x-admin-token': 'secret' }
	} as unknown as APIGatewayProxyEvent;
	return (await updateConfig(event, {} as Context, () => {})) as APIGatewayProxyResult;
}

describe('PUT /api/config closure', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.ADMIN_TOKEN = 'secret';
		vi.mocked(prisma.storeConfig.findFirst).mockResolvedValue(null);
	});

	it('rejects closedFrom after closedUntil', async () => {
		const response = await put({ closedFrom: '2026-12-26', closedUntil: '2026-12-24' });
		expect(response.statusCode).toBe(400);
		expect(prisma.storeConfig.upsert).not.toHaveBeenCalled();
	});

	it('checks the range against the stored date', async () => {
		vi.mocked(prisma.storeConfig.findFirst).mockResolvedValue({
			closedFrom: new Date('2026-12-26T00:00:00Z')
		} as never);
		const response = await put({ closedUntil: '2026-12-24' });
		expect(response.statusCode).toBe(400);
	});

	it('stores dates at UTC midnight, empties the message to null, and returns them as strings', async () => {
		const stored = {
			ordersPaused: true,
			closureMessage: null,
			closedFrom: new Date('2026-12-24T00:00:00Z'),
			closedUntil: new Date('2026-12-26T00:00:00Z')
		};
		vi.mocked(prisma.storeConfig.findFirst)
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce(stored as never);
		const response = await put({
			ordersPaused: true,
			closureMessage: '   ',
			closedFrom: '2026-12-24',
			closedUntil: '2026-12-26'
		});

		expect(response.statusCode).toBe(200);
		const { update } = vi.mocked(prisma.storeConfig.upsert).mock.calls[0][0];
		expect(update).toMatchObject({ closureMessage: null, closedFrom: stored.closedFrom });
		expect(JSON.parse(response.body)).toMatchObject({
			closureMessage: null,
			closedFrom: '2026-12-24',
			closedUntil: '2026-12-26'
		});
	});
});

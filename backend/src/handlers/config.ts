/**
 * Store Config API Handlers
 * GET /api/config - ordersPaused, weekly hours, temporary closure (message + dates)
 * PUT /api/config - admin (x-admin-token): update any of ordersPaused, weeklyHours,
 *   closureMessage, closedFrom, closedUntil (dates YYYY-MM-DD Bogotá, inclusive)
 */

import type { APIGatewayProxyHandler } from 'aws-lambda';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
	DEFAULT_WEEKLY_HOURS,
	type StoreConfigResponse,
	type WeeklyHours
} from '@aristaeus/shared';
import prisma from '../lib/db.js';
import { isAdmin } from '../lib/admin.js';
import { success, badRequest, unauthorized, serverError } from '../lib/response.js';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Times are HH:MM');
const range = z
	.tuple([time, time])
	.refine(([start, end]) => start < end, 'A range must end after it starts');
const weeklyHoursSchema = z.record(
	z.enum(['0', '1', '2', '3', '4', '5', '6']),
	z.array(range).max(2)
);

const date = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates are YYYY-MM-DD')
	.refine((d) => !isNaN(Date.parse(d)), 'Invalid date')
	.nullable();

const updateSchema = z
	.object({
		ordersPaused: z.boolean(),
		weeklyHours: weeklyHoursSchema,
		closureMessage: z
			.string()
			.trim()
			.max(500)
			.nullable()
			.transform((m) => m || null),
		closedFrom: date,
		closedUntil: date
	})
	.partial()
	.strict();

/** The singleton row, defaults filled in. Shared with checkout. */
export async function readStoreConfig(): Promise<StoreConfigResponse> {
	const config = await prisma.storeConfig.findFirst();
	return {
		ordersPaused: config?.ordersPaused ?? false,
		weeklyHours: (config?.weeklyHours as WeeklyHours | null) ?? DEFAULT_WEEKLY_HOURS,
		closureMessage: config?.closureMessage ?? null,
		closedFrom: toDateString(config?.closedFrom),
		closedUntil: toDateString(config?.closedUntil)
	};
}

const toDateString = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const toDbDate = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00Z`) : d);

/** GET /api/config */
export const getConfig: APIGatewayProxyHandler = async () => {
	try {
		return success(await readStoreConfig());
	} catch (error) {
		console.error('Error fetching store config:', error);
		return serverError('Failed to fetch store config');
	}
};

/** PUT /api/config (admin) */
export const updateConfig: APIGatewayProxyHandler = async (event) => {
	if (!isAdmin(event)) return unauthorized();
	try {
		if (!event.body) return badRequest('Request body is required');
		const parsed = updateSchema.safeParse(JSON.parse(event.body));
		if (!parsed.success) return badRequest('Validation failed', parsed.error.flatten());

		const { closedFrom, closedUntil, weeklyHours, ...rest } = parsed.data;
		// Check the range as it will be stored: one side may come from the saved row.
		const current = await readStoreConfig();
		const from = closedFrom === undefined ? current.closedFrom : closedFrom;
		const until = closedUntil === undefined ? current.closedUntil : closedUntil;
		if (from && until && from > until)
			return badRequest('closedFrom must not be after closedUntil');

		const data = {
			...rest,
			weeklyHours: weeklyHours as Prisma.InputJsonValue | undefined,
			closedFrom: toDbDate(closedFrom),
			closedUntil: toDbDate(closedUntil)
		};
		await prisma.storeConfig.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
		return success(await readStoreConfig());
	} catch (error) {
		if (error instanceof SyntaxError) return badRequest('Invalid JSON');
		console.error('Error updating store config:', error);
		return serverError('Failed to update store config');
	}
};

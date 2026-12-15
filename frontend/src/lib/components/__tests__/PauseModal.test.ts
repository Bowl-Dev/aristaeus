import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from 'svelte-i18n';
import PauseModal from '../PauseModal.svelte';

describe('PauseModal (ENG-175)', () => {
	beforeEach(async () => {
		locale.set('es');
		await waitLocale();
	});

	it('shows the default copy without a message', () => {
		const { getByText } = render(PauseModal, { props: { onDismiss: vi.fn() } });
		expect(getByText(/próxima semana no estaremos recibiendo pedidos/)).toBeTruthy();
	});

	it('renders the custom message as paragraphs and the reopen date', () => {
		const { container, getByText, queryByText } = render(PauseModal, {
			props: {
				onDismiss: vi.fn(),
				message: 'Vacaciones de fin de año.\n\nVolvemos con todo.',
				reopensOn: '2027-01-07'
			}
		});
		expect(container.querySelectorAll('#pause-desc p')).toHaveLength(3);
		expect(getByText('Vacaciones de fin de año.')).toBeTruthy();
		expect(queryByText(/próxima semana/)).toBeNull();
		// 2027-01-07 is a Thursday; no off-by-one from the UTC formatting.
		expect(getByText(/Volvemos el jueves,? 7 de enero/)).toBeTruthy();
	});
});

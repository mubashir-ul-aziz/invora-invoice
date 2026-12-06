import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { createInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';

let mockStore: ReturnType<typeof createInvoiceSettingsStore>;

jest.mock('@/state/invoiceSettingsStore', () => {
  const actual = jest.requireActual('@/state/invoiceSettingsStore');
  return {
    ...actual,
    useInvoiceSettingsStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
  };
});

import { InvoiceSettingsScreen } from '../InvoiceSettingsScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen() {
  return render(<InvoiceSettingsScreen navigation={navigation as never} route={{} as never} />);
}

// Kept as its own describe block (defaults + validation-rejection only) —
// see InvoiceSettingsScreen.save.test.tsx for the successful-save paths.
/** The preview is `prefix + 2-digit sequence` (INV-01), never a malformed "INV--1", and never the business code. */
describe('InvoiceSettingsScreen next-number preview', () => {
  it('shows INV-01 before anything is saved', async () => {
    mockStore = createInvoiceSettingsStore(new InMemoryBusinessRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('field-nextInvoiceNumber')).toBeTruthy());
    const text = JSON.stringify(view.getByTestId('field-nextInvoiceNumber').props.children);
    expect(text).toContain('INV-01');
    expect(text).not.toContain('INV--');
  });

  it('shows the saved sequence, zero-padded, without the business code', async () => {
    const repo = new InMemoryBusinessRepository();
    const profile = await repo.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT });
    // Move the counter the only way it can move (M-02): by reserving numbers.
    for (let i = 1; i < 4; i += 1) await repo.reserveNextInvoiceNumber();
    mockStore = createInvoiceSettingsStore(repo);
    await mockStore.getState().load();
    const view = await renderScreen();

    await waitFor(() =>
      expect(JSON.stringify(view.getByTestId('field-nextInvoiceNumber').props.children)).toContain('INV-04'),
    );
    expect(JSON.stringify(view.getByTestId('field-nextInvoiceNumber').props.children)).not.toContain(
      profile.businessCode,
    );
  });
});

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
// Splitting avoids the flows sharing a module/render lifecycle within one
// test file (same reasoning as EditBusinessCardScreen's split in Phase 1).
/** BUG-19 — the number preview never shows a malformed "INV--1". */
describe('InvoiceSettingsScreen next-number preview', () => {
  it('shows a placeholder before a business code exists', async () => {
    mockStore = createInvoiceSettingsStore(new InMemoryBusinessRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('field-nextInvoiceNumber')).toBeTruthy());
    const text = view.getByTestId('field-nextInvoiceNumber');
    expect(JSON.stringify(text.props.children)).toContain('assigned when your first invoice is saved');
    expect(JSON.stringify(text.props.children)).not.toContain('INV--');
  });

  it('shows the real format once the business is set up', async () => {
    const repo = new InMemoryBusinessRepository();
    const profile = await repo.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, nextInvoiceNumber: 4 });
    mockStore = createInvoiceSettingsStore(repo);
    await mockStore.getState().load();
    const view = await renderScreen();

    await waitFor(() =>
      expect(JSON.stringify(view.getByTestId('field-nextInvoiceNumber').props.children)).toContain(
        `INV-${profile.businessCode}-4`,
      ),
    );
  });
});

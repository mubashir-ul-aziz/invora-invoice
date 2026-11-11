import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { EMPTY_INVOICE_ITEM_INPUT } from '@/domain/invoice/types';
import { createInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;
let mockInvoiceSettingsStore: ReturnType<typeof createInvoiceSettingsStore>;

jest.mock('@/state/invoiceTypeStore', () => {
  const actual = jest.requireActual('@/state/invoiceTypeStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
  };
});
jest.mock('@/state/invoiceSettingsStore', () => {
  const actual = jest.requireActual('@/state/invoiceSettingsStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceSettingsStore: (...args: unknown[]) => (mockInvoiceSettingsStore as any)(...args),
  };
});

import { EditInvoiceLineScreen } from '../EditInvoiceLineScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

async function setUp(defaultTaxRate: number | null) {
  const repository = new InMemoryBusinessRepository();
  await repository.saveInvoiceSettings({
    invoicePrefix: 'INV-',
    defaultTaxRate,
    defaultPaymentTermsDays: null,
    defaultInvoiceTemplate: 'classic',
  } as never);
  mockInvoiceTypeStore = createInvoiceTypeStore(repository);
  mockInvoiceSettingsStore = createInvoiceSettingsStore(repository);
  useInvoiceDraftStore.getState().reset();
  useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
}

function renderLine(lineIndex: number | null) {
  return render(<EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex } } as never} />);
}

describe('EditInvoiceLineScreen default tax', () => {
  it('prefills a new line with the configured default tax rate', async () => {
    await setUp(20);
    const view = await renderLine(null);
    await waitFor(() => expect(view.getByTestId('field-taxPercent').props.value).toBe('20'));
  });

  it('leaves tax blank when no default is configured', async () => {
    await setUp(null);
    const view = await renderLine(null);
    await waitFor(() => expect(view.getByTestId('field-taxPercent').props.value).toBe(''));
  });

  it('lets the user change the prefilled rate', async () => {
    await setUp(20);
    const view = await renderLine(null);
    await waitFor(() => expect(view.getByTestId('field-taxPercent')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-taxPercent'), '7.5');
    expect(view.getByTestId('field-taxPercent').props.value).toBe('7.5');
  });

  it('does not overwrite the tax on a line that already exists', async () => {
    await setUp(20);
    useInvoiceDraftStore.getState().addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', taxPercent: 5 });
    const view = await renderLine(0);
    await waitFor(() => expect(view.getByTestId('field-taxPercent').props.value).toBe('5'));
  });
});

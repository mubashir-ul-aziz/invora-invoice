import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type Invoice } from '@/domain/invoice/types';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;

jest.mock('@/state/invoiceTypeStore', () => {
  const actual = jest.requireActual('@/state/invoiceTypeStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
  };
});

import { EditInvoiceLineScreen } from '../EditInvoiceLineScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** One render per file. */
describe('EditInvoiceLineScreen existing Custom invoice snapshot (BUG-04)', () => {
  it('editing a line of an invoice frozen with only Item Name/Unit Price keeps that field set', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    const legacy = {
      id: 'inv_old',
      invoiceNumber: 'INV-OLD-1',
      customerId: 'cust_1',
      customerName: 'Acme Co',
      invoiceTypeId: 'custom',
      issueDate: '2026-06-01',
      dueDate: null,
      notes: null,
      terms: null,
      currency: null,
      customFieldKeys: [],
      items: [{ ...EMPTY_INVOICE_ITEM_INPUT, id: 'line_1', pricingMethodId: 'custom', itemName: 'Old', quantity: null, unitPrice: 40 }],
    } as unknown as Invoice;
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startEdit(legacy, null);

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: 0 } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-itemName')).toBeTruthy());
    expect(view.getByTestId('field-unitPrice')).toBeTruthy();
    expect(view.queryByTestId('field-quantity')).toBeNull();
    expect(view.queryByTestId('field-taxPercent')).toBeNull();
  });
});

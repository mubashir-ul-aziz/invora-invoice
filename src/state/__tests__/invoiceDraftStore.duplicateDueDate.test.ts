import { paymentTermsDaysFromText } from '@/domain/business/types';
import { addDaysIso, todayIsoDate } from '@/domain/invoice/formMapping';
import { EMPTY_INVOICE_ITEM_INPUT, type Invoice } from '@/domain/invoice/types';

import { useInvoiceDraftStore } from '../invoiceDraftStore';

function invoice(terms: string | null): Invoice {
  return {
    id: 'inv_1',
    invoiceNumber: 'INV-05',
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-11-29',
    dueDate: '2026-12-14',
    notes: null,
    terms,
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, id: 'line_1', itemName: 'Widget', quantity: 1, unitPrice: 10 }],
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  } as unknown as Invoice;
}

describe('duplicating keeps the due date in step with the terms (M-16)', () => {
  it('reads "Net N" and "Due on receipt" terms, and ignores free-form text', () => {
    expect(paymentTermsDaysFromText('Net 15')).toBe(15);
    expect(paymentTermsDaysFromText(' net 90 ')).toBe(90);
    expect(paymentTermsDaysFromText('Due on receipt')).toBe(0);
    expect(paymentTermsDaysFromText('Pay within two weeks')).toBeNull();
    expect(paymentTermsDaysFromText(null)).toBeNull();
  });

  it('recomputes the due date from the copied terms', () => {
    useInvoiceDraftStore.getState().startDuplicate(invoice('Net 15'), null, 30);
    expect(useInvoiceDraftStore.getState().dueDate).toBe(addDaysIso(todayIsoDate(), 15));
  });

  it('falls back to the business default terms, or no due date when there are none', () => {
    useInvoiceDraftStore.getState().startDuplicate(invoice('Thanks for your business'), null, 30);
    expect(useInvoiceDraftStore.getState().dueDate).toBe(addDaysIso(todayIsoDate(), 30));
    useInvoiceDraftStore.getState().startDuplicate(invoice(null), null, null);
    expect(useInvoiceDraftStore.getState().dueDate).toBeNull();
  });
});

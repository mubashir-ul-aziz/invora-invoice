import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { PDF_UNAVAILABLE_ON_WEB_MESSAGE, WebPdfService } from '@/data/pdf/WebPdfService';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { createPdfStore } from '@/state/pdfStore';

let mockPdfStore: ReturnType<typeof createPdfStore>;

jest.mock('@/state/pdfStore', () => {
  const actual = jest.requireActual('@/state/pdfStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    usePdfStore: (...args: unknown[]) => (mockPdfStore as any)(...args),
  };
});

const mockOnInvoiceShared = jest.fn().mockResolvedValue(undefined);
jest.mock('@/data/container', () => ({
  ...jest.requireActual('@/data/container'),
  getReviewService: () => ({ onInvoiceShared: mockOnInvoiceShared }),
}));

import { InvoicePdfPreviewScreen } from '../InvoicePdfPreviewScreen';

function makeInput(overrides: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: '2099-01-01',
    notes: 'Thanks for your business',
    terms: 'Net 15',
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 2, unitPrice: 50 }],
    ...overrides,
  };
}

async function setUp(overrides: Partial<InvoiceInput> = {}) {
  const invoices = new InMemoryInvoiceRepository();
  const created = await invoices.create('INV-1', makeInput(overrides));
  const businessRepository = new InMemoryBusinessRepository();
  await businessRepository.saveProfile({
    businessName: 'Acme Supplies',
    logoUri: null,
    address: '1 Main St',
    phone: '555-0000',
    email: 'a@b.test',
    website: null,
    currency: 'USD',
    taxId: null,
    invoicePrefix: 'INV-',
    nextInvoiceNumber: 2,
  });
  const pdfService = new WebPdfService();
  mockPdfStore = createPdfStore({
    invoiceRepository: invoices,
    customerRepository: new InMemoryCustomerRepository([
      { id: 'cust_1', name: 'Acme Co', phone: '555-1111', email: 'acme@test.com', website: null, address: null, notes: null, createdAt: '', updatedAt: '' },
    ]),
    businessRepository,
    paymentRepository: new InMemoryPaymentRepository(),
    pdfService,
    resolveLogo: async () => null,
  });
  return { invoiceId: created.id, pdfService };
}

async function renderScreen(invoiceId: string) {
  return render(
    <InvoicePdfPreviewScreen
      navigation={{} as never}
      route={{ params: { invoiceId } } as never}
    />,
  );
}

/** H-03 — on web the preview is shown with a clear message, and no action that would call window.print is offered. */
describe('InvoicePdfPreviewScreen on web (H-03)', () => {
  it('shows the invoice and a "mobile app" message instead of Share / Preview / WhatsApp / Email', async () => {
    const { invoiceId, pdfService } = await setUp();
    const generate = jest.spyOn(pdfService, 'generatePdf');

    const view = await renderScreen(invoiceId);

    await waitFor(() => expect(view.getByTestId('pdf-preview-screen')).toBeTruthy());
    expect(view.getByTestId('pdf-unavailable-banner')).toBeTruthy();
    expect(view.getByText(PDF_UNAVAILABLE_ON_WEB_MESSAGE)).toBeTruthy();
    expect(view.queryByTestId('pdf-action-share')).toBeNull();
    expect(view.queryByTestId('pdf-action-preview')).toBeNull();
    expect(view.queryByTestId('pdf-action-whatsapp')).toBeNull();
    expect(view.queryByTestId('pdf-action-email')).toBeNull();
    expect(view.queryByTestId('pdf-preview-error')).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });
});

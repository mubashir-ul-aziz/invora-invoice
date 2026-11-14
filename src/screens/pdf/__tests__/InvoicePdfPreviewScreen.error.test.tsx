import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { FakePdfService } from '@/data/pdf/FakePdfService';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { PDF_GENERATION_FAILED_MESSAGE } from '@/domain/pdf/pdfErrors';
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
  const pdfService = new FakePdfService();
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

/** BUG-12 — a failed PDF shows a helpful message and a retry, never a raw exception. */
describe('InvoicePdfPreviewScreen PDF failure (BUG-12)', () => {
  it('shows a friendly error with Try again, and recovers on retry', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { invoiceId, pdfService } = await setUp();
    const original = pdfService.generatePdf.bind(pdfService);
    pdfService.generatePdf = jest
      .fn()
      .mockRejectedValueOnce(new TypeError("Cannot destructure property 'uri' of '(intermediate value)' as it is undefined."))
      .mockImplementation(original);

    const view = await renderScreen(invoiceId);

    await waitFor(() => expect(view.getByTestId('pdf-preview-error')).toBeTruthy());
    expect(view.getByText("Couldn't create the PDF")).toBeTruthy();
    expect(view.getByText(PDF_GENERATION_FAILED_MESSAGE)).toBeTruthy();
    expect(view.queryByText(/destructure|intermediate value|undefined/)).toBeNull();

    await fireEvent.press(view.getByTestId('pdf-preview-retry'));

    await waitFor(() => expect(view.getByTestId('pdf-preview-screen')).toBeTruthy());
    expect(pdfService.generatePdf).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

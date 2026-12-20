import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { FakePdfService } from '@/data/pdf/FakePdfService';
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

describe('InvoicePdfPreviewScreen', () => {
  it('shows a not-found state for a missing invoice', async () => {
    await setUp();
    const view = await renderScreen('missing');
    await waitFor(() => expect(view.getByTestId('pdf-preview-not-found')).toBeTruthy());
  });

  it('renders the business, customer, items, totals, notes and terms', async () => {
    const { invoiceId } = await setUp();
    const view = await renderScreen(invoiceId);

    await waitFor(() => expect(view.getByTestId('pdf-preview-screen')).toBeTruthy());
    // The paper preview; the invoice number and customer are also in the context strip above it.
    const paper = within(view.getByTestId('pdf-preview-paper'));
    expect(paper.getByText('Acme Supplies')).toBeTruthy();
    expect(paper.getByText('INV-1')).toBeTruthy();
    expect(paper.getByText('Acme Co')).toBeTruthy();
    expect(paper.getByText('Widget')).toBeTruthy();
    expect(paper.getByText('Thanks for your business')).toBeTruthy();
    expect(paper.getByText('Net 15')).toBeTruthy();

    // L-08: the header shows the customer's full email and lets it wrap — no one-line "…" cut-off.
    const email = view.getByTestId('pdf-preview-customer-email');
    expect(email.props.children).toBe('acme@test.com');
    expect(email.props.numberOfLines).toBeUndefined();
  });

  it('regenerates the PDF when a different template is picked', async () => {
    const { invoiceId, pdfService } = await setUp();
    const view = await renderScreen(invoiceId);
    await waitFor(() => expect(view.getByTestId('pdf-preview-screen')).toBeTruthy());

    expect(pdfService.generatedHtml).toHaveLength(1);
    fireEvent.press(view.getByTestId('pdf-template-picker-modern'));
    await waitFor(() => expect(pdfService.generatedHtml).toHaveLength(2));
    // Every generated PDF prints its invoice number in each page footer (P3).
    expect(pdfService.generatedInvoiceNumbers).toEqual(['INV-1', 'INV-1']);
  });

  it('"Preview PDF" opens the native print/preview UI for the generated file', async () => {
    const { invoiceId, pdfService } = await setUp();
    const view = await renderScreen(invoiceId);
    await waitFor(() => expect(view.getByTestId('pdf-preview-screen')).toBeTruthy());

    mockOnInvoiceShared.mockClear();
    fireEvent.press(view.getByTestId('pdf-action-preview'));
    await waitFor(() => expect(pdfService.previewedUris).toHaveLength(1));
    // Previewing is not sharing — it never counts toward the Rate Metriqo prompt.
    expect(mockOnInvoiceShared).not.toHaveBeenCalled();
  });

  it('WhatsApp sends the PDF file through the share sheet, and no invoice link is offered', async () => {
    const { invoiceId, pdfService } = await setUp();
    const view = await renderScreen(invoiceId);
    await waitFor(() => expect(view.getByTestId('pdf-preview-screen')).toBeTruthy());

    expect(view.queryByTestId('pdf-action-link')).toBeNull();
    expect(view.queryByText(/portal/i)).toBeNull();
    await fireEvent.press(view.getByTestId('pdf-action-whatsapp'));
    await waitFor(() => expect(pdfService.sharedPdfCalls).toHaveLength(1));
  });

  it('"Share PDF" opens the native share sheet for the generated file', async () => {
    const { invoiceId, pdfService } = await setUp();
    const view = await renderScreen(invoiceId);
    await waitFor(() => expect(view.getByTestId('pdf-preview-screen')).toBeTruthy());

    mockOnInvoiceShared.mockClear();
    fireEvent.press(view.getByTestId('pdf-action-share'));
    await waitFor(() => expect(pdfService.sharedPdfCalls).toHaveLength(1));
    // A successful share counts toward the one-time Rate Metriqo prompt.
    await waitFor(() => expect(mockOnInvoiceShared).toHaveBeenCalledTimes(1));
  });
});
